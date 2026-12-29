// The beasts of the margins: how each is drawn in pieces, and how the pieces are posed.
// Everything is in world units with the middle of the beast at 0, 0, looking to the right.

import { C } from '../../palette.ts'
import type { Enemy } from '../../sim/types.ts'
import { Atlas, arcPts, blobPts, chalkLine, contour, crayonLine, curve, flat, hatch, inkLine, inside, mix, type Ctx, type Rand } from '../brush.ts'
import type { Rig, Take } from './rig.ts'
import { takes } from './rig.ts'
import { BONE, PINK, RED, STEEL, WINE, WOOD, bakeEyes, dots, fur, skin, type EyeName, type Eyes } from './skin.ts'

const TAU = Math.PI * 2, PX = 2.4

/** What a pose may read. Times are already on twos; the shares 0..1 ease in and out. */
export interface Mood {
  t: number
  k: number // progress of the act
  wind: number; hit: number; tired: number; dizzy: number; sleep: number; hurt: number
  open: number // the snail's plates
  walk: number // grows with the way it has gone
  pace: number // 0..1, how fast it is moving
  lookX: number; lookY: number // towards the nearest ball, x already in the figure's own direction
  aimX: number; aimY: number // unit direction of its attack, likewise
  blink: boolean
}

export interface Beasts { eyes: Eyes; snail: Snail; boar: Boar; toad: Toad; moth: Moth; doll: Doll }

export function bakeBeasts(at: Atlas): Beasts {
  return { snail: bakeSnail(at), boar: bakeBoar(at), toad: bakeToad(at), moth: bakeMoth(at), doll: bakeDoll(at), eyes: bakeEyes(at) }
}

const POSES: Record<Enemy['kind'], (g: Rig, b: Beasts, e: Enemy, m: Mood) => void> = {
  shell: (g, b, e, m) => poseSnail(g, b, e, m), ram: (g, b, e, m) => poseBoar(g, b, e, m), spitter: (g, b, e, m) => poseToad(g, b, e, m),
  wisp: (g, b, e, m) => poseMoth(g, b, e, m), dummy: (g, b, e, m) => poseDoll(g, b, e, m),
  dredger: (g, b, e, m) => poseBoar(g, b, e, m), winder: (g, b, e, m) => poseToad(g, b, e, m), listener: (g, b, e, m) => poseMoth(g, b, e, m),
  knee: (g, b, e, m) => poseDoll(g, b, e, m), head: (g, b, e, m) => poseDoll(g, b, e, m),
}
export function pose(g: Rig, b: Beasts, e: Enemy, m: Mood): void { POSES[e.kind](g, b, e, m) }

function look(m: Mood): EyeName {
  return m.dizzy > 0.4 ? 'dizzy' : m.hurt > 0.3 ? 'shut' : m.sleep > 0.5 || m.blink ? 'shut' : m.tired > 0.4 ? 'tired' : m.wind > 0.15 || m.hit > 0.2 ? 'angry' : 'calm'
}

function eye(g: Rig, b: Beasts, m: Mood, x: number, y: number, size: number, kind: EyeName, turn = 0): void {
  g.put(b.eyes[kind], x, y, turn, size, size)
  if (kind === 'calm' || kind === 'angry' || kind === 'wide' || kind === 'tired') {
    const low = kind === 'calm' || kind === 'wide' ? 0.6 : 2.6
    g.put(b.eyes.pupil, x + m.lookX * 3.4 * size, y + (m.lookY * 2.2 + low) * size, 0, size, size)
  }
}

// --- the snail knight -----------------------------------------------------------------------
// The old enemy from the margins. Steel lames cover its front and top; behind them it is soft and patched.

interface Snail { foot: Take; back: Take; plate: Take[]; helm: Take; stalk: Take; plume: Take }

/** One lame of the shell: a slice of a dome between two angles, 0 at the front, 90 on top. */
function lame(c: Ctx, r: Rand, a0: number, a1: number, far: number): void {
  const rad = Math.PI / 180, p: number[] = [], n = 6
  const at = (deg: number, q: number): void => { p.push(Math.cos(deg * rad) * q, -Math.sin(deg * rad) * q) }
  at(a0 + 3, 9); at(a0, far * 0.55); at(a0 - 1, far - 1); at(a0 - 1, far - 1)
  for (let i = 0; i <= n; i++) at(a0 + ((a1 - a0) * i) / n, far + 2.2 * Math.sin((i / n) * Math.PI))
  at(a1, far - 2); at(a1, far * 0.55); at(a1 - 3, 9)
  // A blunt spike in the middle of its rim.
  const mid = ((a0 + a1) / 2) * rad, sx = Math.cos(mid), sy = -Math.sin(mid), f = far + 1
  const spike = [sx * f - sy * 5, sy * f + sx * 5, sx * (f + 11), sy * (f + 11), sx * f + sy * 5, sy * f - sx * 5]
  skin(c, spike, STEEL, r, { deep: 2.5, line: 2.4, ink: 1 })
  const poly = curve(p, true, 2)
  skin(c, poly, STEEL, r, { deep: 5, line: 3, angle: 1.2 - mid, light: 1 })
  inside(c, poly, () => {
    // Shadow under the next lame, a raised border, and two rivets.
    const edge = arcSpoke(a1 - 7, 12, far), line = arcSpoke(a0 + 6, 13, far - 2)
    hatch(c, [...edge, ...arcSpoke(a1 + 2, far, 12)], -(a1 - 90) * rad + 0.4, 2.4, 1.2, { rand: r, loose: 0.6 })
    inkLine(c, line, 1.3, { rand: r, taper: 0.1 })
    chalkLine(c, arcPts(0, 0, far - 3.6, far - 3.6, -(a1 - 9) * rad, -(a0 + 5) * rad), 3, { rand: r, press: 0.85, taper: 0.3 })
    for (const q of [far * 0.46, far * 0.8]) { const t = (a0 + 11) * rad, x = Math.cos(t) * q, y = -Math.sin(t) * q; flat(c, blobPts(x, y, 2.5, 2.5, 0.05, r), C.ink); flat(c, blobPts(x - 0.6, y - 0.7, 1.2, 1.2, 0.05, r), C.chalk) }
  })
}
function arcSpoke(deg: number, from: number, to: number): number[] {
  const t = (deg * Math.PI) / 180, m = (from + to) / 2
  return [Math.cos(t) * from, -Math.sin(t) * from, Math.cos(t - 0.02) * m, -Math.sin(t - 0.02) * m, Math.cos(t) * to, -Math.sin(t) * to]
}

function bakeSnail(at: Atlas): Snail {
  return {
    back: takes(at, 2, 401, 92, 86, PX, (c, r) => {
      const p = curve([-34, 26, -40, 8, -37, -13, -23, -29, -2, -33, 16, -27, 26, -8, 24, 14, 10, 28, -14, 31], true)
      skin(c, p, PINK, r, { deep: 9, line: 3, ink: 0.6 })
      const s: number[] = []
      for (let i = 0; i <= 44; i++) { const u = i / 44, t = 2.2 + u * TAU * 1.9, q = 2 + 24 * u; s.push(-9 + Math.cos(t) * q, -1 + Math.sin(t) * q * 0.96) }
      crayonLine(c, s, 4.4, { rand: r, color: C.enemy, press: 0.6, taper: [0.2, 0.1] })
      inkLine(c, s, 1.9, { rand: r, taper: [0.2, 0.3] })
      // An old wound, sewn up with a patch.
      const patch = curve([-37, -9, -37, -9, -24, -12, -24, -12, -21, 3, -21, 3, -35, 6, -35, 6], true)
      skin(c, patch, { ...PINK, base: mix(C.enemy, C.chalk, 0.74), ground: mix(C.enemy, C.chalk, 0.6) }, r, { line: 1.7, deep: 3, ink: 0 })
      for (const [x, y, u, v] of [[-31, -13.5, -30, -8], [-24, -7, -19, -8], [-23, 0, -18.4, -0.4], [-28, 2, -27, 7], [-39, -3, -33.5, -4]] as const) inkLine(c, [x, y, u, v], 1.4, { rand: r, taper: 0.15 })
    }),
    foot: takes(at, 2, 402, 132, 62, PX, (c, r, n) => {
      const s = n * 1.4
      const p = curve([-62, 37, -50, 29, -30, 23, -6, 17, 14, 14, 26, 4, 32, -8, 42, -12, 52, -6, 54, 8, 50, 22, 54, 33, 52, 38, 34, 38.5 - s, 18, 38, 2, 38.6 - s, -16, 38, -34, 38.6 - s, -50, 38.4], true)
      skin(c, p, RED, r, { deep: 8, line: 3, angle: -0.35 })
      // The sole ripples as it creeps.
      for (let x = -46; x < 48; x += 11) inkLine(c, [x + s * 2, 37, x + 4 + s * 2, 31.5, x + 9 + s * 2, 30.5], 1.5, { rand: r, taper: [0.1, 0.7] })
      crayonLine(c, [-50, 32, -20, 25.5, 16, 20, 34, 6], 2.2, { rand: r, color: RED.lit, press: 0.5, taper: 0.4 })
      dots(c, [40, 2, 45, 9, 38, 14, 24, 22, 8, 26], 1.5, C.enemyDark, r)
    }, 0.5, 0.36),
    plate: [[-40, 6], [0, 46], [40, 84], [78, 121]].map(([a, b], i) => {
      const hi = Math.max(0, Math.sin((Math.min(90, b!) * Math.PI) / 180)) * 57 + 6, lo = a! < 0 ? 32 : 8, right = b! > 100 ? 26 : 58, left = b! > 90 ? 34 : 8
      return takes(at, 2, 410 + i, left + right, hi + lo, PX, (c, r) => lame(c, r, a!, b!, 43), left / (left + right), hi / (hi + lo))
    }),
    helm: takes(at, 2, 420, 56, 50, PX, (c, r) => {
      const p = curve([-13, 15, -16, -2, -11, -14, 1, -18, 12, -12, 15, -6, 28, 5, 28, 5, 15, 12, 11, 18, -2, 19], true)
      skin(c, p, STEEL, r, { deep: 6, line: 3.1, light: 1 })
      // The visor: its edge, the slit it peers through, holes to breathe.
      inkLine(c, [-3, -16, -5, 0, -2, 17], 1.8, { rand: r, taper: 0.1 })
      inkLine(c, [2, -5.5, 10, -3.6, 18, 0.8], 3.8, { rand: r, taper: 0.12 })
      dots(c, [6, 5, 11, 5.4, 16, 6.4, 8, 10, 13, 10], 1.25, C.ink, r)
      flat(c, blobPts(-6.5, -1, 3, 3, 0.05, r), C.ink); flat(c, blobPts(-7.1, -1.7, 1.5, 1.5, 0.05, r), C.chalk)
      chalkLine(c, [-10, -9, -4, -14, 4, -14.4], 2.8, { rand: r, press: 0.9 })
    }, 0.45, 0.5),
    stalk: takes(at, 2, 421, 22, 32, PX, (c, r) => {
      const p = curve([-3.4, 3, -2.6, -8, 1, -18, 1, -24, 6.4, -24, 6.6, -16, 3.6, -7, 3.4, 3], true)
      skin(c, p, RED, r, { deep: 3, line: 2.3, width: 2.5, ink: 0.4 })
    }, 0.36, 0.86),
    plume: takes(at, 2, 422, 44, 36, PX, (c, r) => {
      for (const [bx, by, ex, ey, w] of [[-9, -16, -30, -9, 7], [-10, -21, -32, -18, 7.5], [-7, -25, -26, -28, 6.5]] as const) {
        inkLine(c, [2, 0, bx, by, ex, ey], w + 2.8, { rand: r, taper: [0.3, 0.6] })
        crayonLine(c, [2, 0, bx, by, ex, ey], w, { rand: r, color: C.danger, press: 0.95, taper: [0.3, 0.55] })
        inkLine(c, [0, -2, bx, by, ex + 4, ey], 1, { rand: r, taper: 0.4 })
      }
    }, 0.82, 0.9),
  }
}

function poseSnail(g: Rig, b: Beasts, e: Enemy, m: Mood): void {
  const s = b.snail, breath = Math.sin(m.t * 2.3), air = e.act === 'attack' && !e.grounded ? 1 : 0, creep = Math.sin(m.walk * 2.6)
  g.parts = 12
  const kind = look(m), hide = Math.max(m.wind * 0.9, m.sleep), sway = Math.sin(m.t * 1.7) * 0.1
  const hx = 41 - 11 * hide + 5 * air + creep * 1.5 - 3 * m.tired, hy = -9 + 5 * hide + 12 * m.tired + 5 * m.dizzy - breath
  const droop = m.tired * 0.9 + m.dizzy * 0.5 - m.wind * 0.5
  const st = (far: boolean): void => {
    // Eyes on stalks: they peer at whoever is near, and lie back before the leap.
    const wag = m.dizzy * Math.sin(m.t * 9 + (far ? 2 : 0)) * 0.5
    g.push(far ? -4 : 5, -14, (far ? -0.42 : 0.16) + sway * (far ? 1 : -1) + droop * (far ? 0.7 : 1) + wag + m.lookX * 0.12, 1, 1 - 0.3 * m.sleep)
    g.put(s.stalk, 0, 0)
    g.pop()
    const a = (far ? -0.42 : 0.16) + sway * (far ? 1 : -1) + droop * (far ? 0.7 : 1) + wag + m.lookX * 0.12, l = 25 * (1 - 0.3 * m.sleep)
    eye(g, b, m, (far ? -4 : 5) + Math.sin(a) * l + 3.4 * Math.cos(a), -14 - Math.cos(a) * l + 3.4 * Math.sin(a), 0.86, kind)
  }
  g.push(hx, hy, 0.12 * m.tired + m.dizzy * (0.25 + 0.12 * Math.sin(m.t * 8)) - 0.25 * air); st(true); g.pop()
  g.put(s.foot, 0, 0, air * 0.12, 1 + 0.025 * creep * m.pace - 0.08 * m.wind, 1)
  g.push(-3, -5 - breath * 0.9 + 3 * m.wind - 4 * air, -0.13 * m.wind + 0.16 * air + 0.04 * creep * m.pace)
  g.put(s.back, 0, 2, 0, 1 + 0.02 * breath, 1 + 0.02 * breath)
  // From the top down, each lame over the last. Open, they spring apart like a fan.
  for (let i = 3; i >= 0; i--) {
    const away = m.open * 13, mid = ((22 - 39 * i) * Math.PI) / 180
    g.put(s.plate[i]!, Math.cos(mid) * away, Math.sin(mid) * away - m.open * 3, -m.open * (0.28 * i - 0.25) + m.open * 0.05 * Math.sin(m.t * 12 + i))
  }
  g.pop()
  g.push(hx, hy, 0.12 * m.tired + m.dizzy * (0.25 + 0.12 * Math.sin(m.t * 8)) - 0.25 * air + 0.14 * m.wind)
  g.put(s.plume, -4, -13, sway * 0.8 - 0.5 * air - 0.25 * m.wind + 0.5 * m.tired)
  g.put(s.helm, 0, 0)
  st(false)
  g.pop()
}

// --- the boar-ram ---------------------------------------------------------------------------

interface Boar { body: Take; mane: Take; head: Take; horn: Take; hornFar: Take; fore: Take; hind: Take; tail: Take; ear: Take; steam: Take }

function hornOf(c: Ctx, r: Rand, dim: boolean): void {
  const p: number[] = []
  for (let i = 0; i <= 40; i++) { const u = i / 40, t = -2.5 + u * 5.6, q = 14.5 * (1 - 0.62 * u); p.push(-3 + Math.cos(t) * q + u * 4, 1 + Math.sin(t) * q) }
  inkLine(c, p, 16.5, { rand: r, taper: [0.02, 1], swell: 0, wobble: 0.02 })
  crayonLine(c, p, 11.8, { rand: r, color: dim ? BONE.ground : BONE.base, press: 1, taper: [0.02, 1], swell: 0, wobble: 0.02 })
  crayonLine(c, p, 8, { rand: r, color: dim ? BONE.ground : BONE.base, press: 1, taper: [0.02, 1], swell: 0, wobble: 0.02 })
  for (let i = 3; i < 34; i += 4) {
    // Rings of growth, closer together towards the tip.
    const x = p[i * 2]!, y = p[i * 2 + 1]!, dx = p[i * 2 + 2]! - x, dy = p[i * 2 + 3]! - y, l = Math.hypot(dx, dy) || 1, w = 6.6 * Math.sin(((1 - i / 40) / 0.9) * 1.5)
    inkLine(c, [x - (dy / l) * w, y + (dx / l) * w, x + (dx / l) * 1.6, y + (dy / l) * 1.6, x + (dy / l) * w, y - (dx / l) * w], 1.5, { rand: r, taper: [0.1, 0.5] })
  }
}

function bakeBoar(at: Atlas): Boar {
  const back = [-41, -8, -36, -19, -20, -26, -2, -32, 12, -41, 28, -37]
  const leg = (c: Ctx, r: Rand, w: number, bend: number): void => {
    const p = curve([-w, -6, w, -6, w * 0.8 + bend, 5, w * 0.5, 13, w * 0.62, 18, -w * 0.62, 18, -w * 0.55, 12, -w * 0.8 + bend, 5], true)
    skin(c, p, RED, r, { deep: 4, line: 2.8, angle: -1.3 })
    const h = curve([-w * 0.72, 14, -w * 0.72, 14, w * 0.7, 14, w * 0.7, 14, w * 0.95, 22, w * 0.95, 22, -w * 0.8, 22, -w * 0.8, 22], true)
    flat(c, h, C.ink)
    chalkLine(c, [-w * 0.4, 16, -w * 0.5, 20], 1.4, { rand: r, press: 0.7 })
    inkLine(c, [w * 0.1, 22, w * 0.05, 16], 1, { rand: r, color: C.inkLight })
  }
  return {
    body: takes(at, 2, 501, 100, 80, PX, (c, r) => {
      const p = curve([...back, 38, -20, 41, 2, 33, 18, 14, 24, -8, 20, -26, 23, -40, 14], true)
      skin(c, p, RED, r, { deep: 10, line: 3.4 })
      inside(c, p, () => {
        // Muscle of the shoulder, ribs, and coarse hair following the form.
        inkLine(c, [10, -30, 2, -14, 6, 4, 16, 14], 2.1, { rand: r, taper: 0.45 })
        for (let i = 0; i < 3; i++) inkLine(c, [-8 - i * 8, -14 + i, -12 - i * 8, 0, -9 - i * 8, 11], 1.4, { rand: r, taper: 0.5 })
        for (let i = 0; i < 22; i++) { const x = -34 + r() * 66, y = -22 + r() * 32; inkLine(c, [x, y, x - 4 - r() * 3, y + 3 + r() * 3], 1, { rand: r, taper: [0.1, 0.9], a: 0.8 }) }
        chalkLine(c, [-34, -13, -20, -21, -2, -27, 12, -35], 3, { rand: r, press: 0.42, taper: 0.4 })
      })
    }),
    mane: takes(at, 2, 502, 104, 58, PX, (c, r) => {
      const line = curve([-40, 13, -34, 3, -20, -4, -2, -10, 12, -19, 26, -16], false)
      fur(c, line, 3.6, 19, -0.75, 4.2, r)
      fur(c, line, 5.2, 14, -0.8, 3.2, r, C.enemy, true)
      fur(c, line, 4.4, 8, -0.7, 2.6, r)
    }, 0.5, 0.72),
    head: takes(at, 2, 503, 74, 62, PX, (c, r) => {
      const p = curve([-17, -10, -8, -20, 6, -20, 17, -11, 28, -1, 40, 3, 43, 12, 38, 21, 26, 22, 12, 26, -4, 22, -16, 10], true)
      skin(c, p, RED, r, { deep: 8, line: 3.3 })
      const nose = blobPts(38.5, 11, 5.6, 9.6, 0.04, r, -0.18)
      skin(c, nose, PINK, r, { deep: 3, line: 2.6, ink: 0.4 })
      flat(c, blobPts(39.6, 7.4, 1.5, 2.3, 0.05, r, 0.2), C.ink); flat(c, blobPts(39.4, 14.6, 1.5, 2.3, 0.05, r, -0.2), C.ink)
      for (let i = 0; i < 3; i++) inkLine(c, [20 + i * 4.4, -5 + i * 2.5, 23 + i * 4.2, 1 + i * 2], 1.5, { rand: r, taper: 0.3 })
      inkLine(c, [34, 21, 24, 15.5, 12, 17, 5, 13], 2.5, { rand: r, taper: [0.1, 0.4] })
      // The tusk it is so proud of.
      const tusk = curve([20, 17.5, 25, 17, 30, 10, 31.5, 1, 31.5, 1, 26, 6, 21, 11], true)
      flat(c, tusk, C.chalk); contour(c, tusk, 2, { rand: r })
      fur(c, [2, 25, 14, 25.5], 3, 9, Math.PI, 2.2, r)
    }, 0.34, 0.5),
    horn: takes(at, 2, 504, 50, 48, PX, (c, r) => hornOf(c, r, false)),
    hornFar: takes(at, 1, 505, 50, 48, PX, (c, r) => hornOf(c, r, true)),
    fore: takes(at, 2, 506, 30, 34, PX, (c, r) => leg(c, r, 8.5, 1), 0.5, 0.25),
    hind: takes(at, 2, 507, 32, 34, PX, (c, r) => leg(c, r, 9.5, -1.5), 0.5, 0.25),
    tail: takes(at, 2, 508, 32, 30, PX, (c, r) => {
      const p = [2, 2, -7, 0, -11, -7, -5, -10, -5, -4, -13, -6, -20, -11]
      inkLine(c, p, 5.2, { rand: r, taper: 0.2 }); crayonLine(c, p, 2.6, { rand: r, color: RED.base, press: 1, taper: 0.2 })
      for (let i = 0; i < 5; i++) inkLine(c, [-19, -11, -23 - r() * 5, -14 + i * 2.4], 2, { rand: r, taper: [0.1, 0.9] })
    }, 0.86, 0.6),
    ear: takes(at, 2, 509, 26, 28, PX, (c, r) => {
      const p = curve([2, 3, -6, -4, -14, -18, -14, -18, -1, -14, 6, -3], true)
      skin(c, p, RED, r, { deep: 4, line: 2.6 }); hatch(c, curve([0, 0, -10, -14, 1, -9], true), 1, 2.4, 1.2, { rand: r })
    }, 0.62, 0.82),
    steam: takes(at, 3, 510, 34, 24, PX, (c, r) => {
      for (let i = 0; i < 2; i++) { const s: number[] = []; for (let j = 0; j <= 16; j++) { const u = j / 16, t = u * 5.4 + i; s.push(4 + u * 14 + Math.cos(t) * (1.5 + 4 * u), (i ? 5 : -5) * (0.4 + u) + Math.sin(t) * (1.5 + 3.4 * u)) } chalkLine(c, s, 2.6, { rand: r, press: 0.9, taper: [0.1, 0.6] }) }
    }, 0.1, 0.5),
  }
}

function poseBoar(g: Rig, b: Beasts, _e: Enemy, m: Mood): void {
  const s = b.boar, breath = Math.sin(m.t * (m.tired > 0.3 ? 9 : 2.8)), kind = look(m)
  g.parts = 14
  // Trotting it swings its legs in pairs, charging it stretches them out both ways.
  const gait = m.walk * (m.hit > 0.5 ? 1.5 : 2.2), go = Math.min(1, m.pace * 1.4) * (1 - m.wind), sw = (o: number): number => Math.sin(gait + o) * (0.55 * go + 0.4 * m.hit) + (m.dizzy ? (o > 1 ? 0.35 : -0.35) * m.dizzy : 0)
  const paw = m.wind * Math.max(0, Math.sin(m.k * 20)) * 0.9, lift = (o: number): number => -Math.max(0, Math.cos(gait + o)) * 4 * go
  const rear = -0.2 * m.wind + 0.07 * m.hit, bob = Math.abs(Math.sin(gait)) * -3 * go + breath * 0.8 + m.tired * 3
  g.tint = shade(g.tint)
  g.put(s.hind, -20, 13 + lift(2.4), sw(2.4)); g.put(s.fore, 27, 12 + lift(5.4), sw(5.4))
  g.tint = plain(g.tint)
  g.push(0, bob, rear)
  g.put(s.tail, -40, -8, 0.3 * Math.sin(m.t * 5) + 0.5 * m.wind)
  g.put(s.mane, 0, -22, -0.06 * m.wind, 1, 0.82 + 0.5 * m.wind + 0.18 * m.hit + 0.03 * breath)
  g.put(s.body, 0, 0, 0, 1, 1 + 0.015 * breath)
  g.pop()
  g.put(s.hind, -28, 13 + lift(0), sw(0)); g.put(s.fore, 16, 13 + lift(3.1) - paw * 6, sw(3.1) - paw)
  // The head sinks to aim the horns, and hangs when it is out of breath.
  const nod = 0.05 * breath + 0.34 * m.wind + 0.3 * m.hit + 0.32 * m.tired + m.dizzy * 0.25 * Math.sin(m.t * 7) + 0.3 * m.sleep + m.lookY * 0.12 * (1 - m.wind)
  g.push(25 - 7 * m.wind + 7 * m.hit, -9 + bob + 9 * m.wind + 4 * m.hit + 6 * m.tired, nod + rear * 0.5 - m.hurt * 0.4)
  g.put(s.hornFar, 6, -16, 0.35 - 0.2 * m.hit, 0.8, 0.8)
  g.put(s.head, 0, 0)
  eye(g, b, m, 13.5, -4.5, 0.66, kind, 0.12)
  g.put(s.ear, -9, -9, 0.15 * Math.sin(m.t * 3.1) - 0.5 * m.wind - 0.5 * m.hit + 0.6 * m.tired)
  g.put(s.horn, 0, -8, -0.15 * m.hit - 0.1 * m.wind)
  if (m.wind > 0.2 || m.tired > 0.3) { const u = (m.t * 2.4) % 1; g.put(s.steam, 44 + u * 5, 13, 0.15, 0.6 + 0.6 * u, 0.6 + 0.6 * u, 1 - u) }
  g.pop()
}

// Far legs are drawn with a darker crayon.
let kept = 0xffffff
function shade(tint: number): number { kept = tint; return tint === 0xffffff ? 0xb09aa0 : tint }
function plain(_: number): number { return kept }

// --- the toad in the flower -------------------------------------------------------------------

interface Toad { petals: Take; front: Take; leaf: Take; body: Take; cheek: Take; sac: Take; shut: Take; purse: Take; open: Take; lid: Take; hand: Take }

function petal(x: number, y: number, turn: number, long: number, wide: number): number[] {
  const c = Math.cos(turn), s = Math.sin(turn), out: number[] = []
  for (const [u, v] of [[-0.12, 0], [-0.46, 0.34], [-0.4, 0.7], [-0.1, 0.94], [0.06, 1.08], [0.06, 1.08], [0.16, 0.9], [0.44, 0.66], [0.44, 0.3], [0.12, 0]] as const) { const px = u * wide, py = -v * long; out.push(x + px * c - py * s, y + px * s + py * c) }
  return curve(out, true)
}

function petalDraw(c: Ctx, r: Rand, p: number[], x: number, y: number, turn: number, long: number, s = WINE): void {
  skin(c, p, s, r, { deep: 6, line: 2.8, angle: turn - 1.4 })
  inside(c, p, () => { for (let i = -1; i <= 1; i++) { const t = turn + i * 0.16; inkLine(c, [x + Math.sin(turn) * 8, y - Math.cos(turn) * 8, x + Math.sin(t) * long * 0.45, y - Math.cos(t) * long * 0.45, x + Math.sin(t * 1.02) * long * (0.86 - Math.abs(i) * 0.1), y - Math.cos(t) * long * (0.86 - Math.abs(i) * 0.1)], 1.5, { rand: r, taper: [0.1, 0.7] }) } })
}

function bakeToad(at: Atlas): Toad {
  return {
    petals: takes(at, 2, 601, 124, 80, PX, (c, r) => {
      for (const t of [-1.22, 1.24, -0.72, 0.74, 0.02]) { const l = 58 - Math.abs(t) * 7; petalDraw(c, r, petal(0, 26, t, l, 30), 0, 26, t, l) }
    }, 0.5, 0.56),
    front: takes(at, 2, 602, 108, 54, PX, (c, r) => {
      // The calyx, two petals folded outward over the rim, and roots that hold it to the ground.
      for (const s of [-1, 1]) for (const [x, w] of [[20, 5], [33, 4], [11, 4.4]] as const) inkLine(c, [s * x * 0.3, 24, s * x * 0.8, 29, s * (x + 11), 33], w, { rand: r, taper: [0.05, 0.9] })
      const cup = curve([-29, 8, -14, 13, 0, 14.5, 14, 13, 29, 8, 25, 22, 14, 32, 0, 34, -14, 32, -25, 22], true)
      skin(c, cup, WINE, r, { deep: 7, line: 3, angle: 1.3 })
      for (const [t, l] of [[-1.95, 40], [1.95, 40], [-2.65, 27], [2.65, 27]] as const) { const x = Math.sign(t) * 7, p = petal(x, 15, t, l, 25); petalDraw(c, r, p, x, 15, t, l, { ...WINE, base: mix(C.enemyDark, C.enemy, 0.62) }) }
    }, 0.5, 0.34),
    leaf: takes(at, 2, 603, 58, 40, PX, (c, r) => {
      const p = curve([0, 3, 12, -9, 28, -14, 44, -9, 52, 0, 52, 0, 38, 4, 20, 7], true)
      skin(c, p, { base: C.inkLight, ground: mix(C.ink, C.inkLight, 0.4), lit: mix(C.inkLight, C.chalk, 0.4), dark: C.ink }, r, { deep: 6, line: 2.4 })
      inkLine(c, [0, 2, 24, -3, 48, -1], 2, { rand: r, taper: [0.1, 0.7] })
      for (let i = 0; i < 4; i++) inkLine(c, [12 + i * 9, -1.6, 17 + i * 9, -8 + i], 1.2, { rand: r, taper: [0.1, 0.7] })
    }, 0.06, 0.62),
    body: takes(at, 2, 604, 84, 72, PX, (c, r) => {
      const p = curve([-34, 16, -36, -1, -30, -14, -22, -22, -11, -23, -3, -18, 5, -18, 13, -23, 24, -21, 31, -13, 36, 0, 34, 16, 18, 27, -18, 27], true)
      skin(c, p, RED, r, { deep: 10, line: 3.4 })
      inside(c, p, () => {
        skin(c, blobPts(1, 24, 25, 15, 0.03, r), PINK, r, { deep: 5, line: 0.1, ink: 0.3 })
        for (let i = 0; i < 3; i++) inkLine(c, [-16 + i * 2, 15 + i * 4, 0, 18 + i * 4, 17 - i * 2, 15 + i * 4], 1.2, { rand: r, taper: 0.4 })
      })
      // Warts, each with a crescent of shade.
      for (const [x, y, s] of [[-28, -6, 2.8], [-31, 4, 2.2], [-23, -13, 2], [29, -7, 2.8], [32, 3, 2.1], [24, -14, 1.9], [0, -12, 2.3], [-7, -14, 1.6], [7, -13, 1.7]] as const) { const w = blobPts(x, y, s, s, 0.08, r); flat(c, w, RED.lit); contour(c, w, 1.4, { rand: r, shade: 1 }) }
    }),
    cheek: takes(at, 2, 605, 40, 40, PX, (c, r) => { const p = blobPts(0, 0, 16, 15.5, 0.02, r); skin(c, p, PINK, r, { deep: 7, line: 2.6, ink: 0.5 }); chalkLine(c, arcPts(0, 0, 10.5, 10, -2.9, -1.7), 3, { rand: r, press: 1 }) }),
    sac: takes(at, 2, 606, 60, 46, PX, (c, r) => { const p = blobPts(0, 0, 26, 19, 0.02, r); skin(c, p, PINK, r, { deep: 9, line: 2.8, ink: 0.5 }); for (let i = -1; i <= 1; i++) inkLine(c, arcPts(0, -14 - i * 2, 22 + i * 2, 26, 0.5, 2.6), 1.1, { rand: r, taper: 0.4, a: 0.7 }); chalkLine(c, arcPts(0, 0, 19, 13, -2.8, -1.8), 3.2, { rand: r, press: 1 }) }),
    shut: takes(at, 2, 607, 68, 24, PX, (c, r) => {
      inkLine(c, [-28, -5, -25, 0, -12, 3.6, 0, 1.6, 12, 3.8, 25, 0, 28, -5.6], 3.2, { rand: r, taper: 0.12 })
      inkLine(c, [-10, 8.6, 0, 9.8, 10, 8.4], 1.4, { rand: r, taper: 0.4 }); dots(c, [-3, -4, 3.4, -4.2], 1.3, C.ink, r)
    }),
    purse: takes(at, 2, 608, 34, 32, PX, (c, r) => {
      const p = blobPts(0, 0, 10.5, 9.5, 0.07, r)
      skin(c, p, PINK, r, { deep: 3, line: 2.8, ink: 0 }); flat(c, blobPts(0.5, 0.5, 5.5, 4.8, 0.08, r), C.danger); contour(c, blobPts(0.5, 0.5, 5.7, 5, 0.08, r), 1.8, { rand: r })
      for (let i = 0; i < 9; i++) { const t = (i / 9) * TAU + r() * 0.2; inkLine(c, [Math.cos(t) * 10, Math.sin(t) * 9, Math.cos(t) * 6.4, Math.sin(t) * 5.8], 1.2, { rand: r, taper: 0.3 }) }
    }),
    open: takes(at, 2, 609, 58, 54, PX, (c, r) => {
      const lip = blobPts(0, 0, 22, 19.5, 0.03, r), hole = blobPts(0, 0.6, 18, 15.4, 0.03, r)
      skin(c, lip, PINK, r, { deep: 4, line: 3.2, ink: 0.3 }); flat(c, hole, C.ink)
      inside(c, hole, () => { skin(c, blobPts(1, 13, 12, 8, 0.05, r), { ...RED, base: C.danger }, r, { line: 1.6, deep: 3, ink: 0 }); inkLine(c, [1, 5, 1, 13], 1.3, { rand: r }) })
      contour(c, hole, 2, { rand: r, shade: 0.3 })
    }),
    lid: takes(at, 2, 610, 30, 26, PX, (c, r) => skin(c, curve([-12, 8, -12.5, -2, -7, -10, 1, -12, 8.5, -9, 12.6, -1, 12, 8], true), RED, r, { deep: 4, line: 2.8 })),
    hand: takes(at, 2, 611, 26, 24, PX, (c, r) => {
      const p = curve([-6, -9, 4, -9, 6, 0, 10, 6, 8, 9, 4, 6, 3, 10, -0.5, 10.4, -1.6, 6, -5.4, 9.4, -8.6, 7.4, -6, 0], true)
      skin(c, p, RED, r, { deep: 3, line: 2.4, ink: 0.4 })
    }),
  }
}

function poseToad(g: Rig, b: Beasts, _e: Enemy, m: Mood): void {
  const s = b.toad, breath = Math.sin(m.t * 2.1), kind = look(m), w = m.wind, spit = m.hit
  g.parts = 16
  const sway = Math.sin(m.t * 1.5) * 0.03
  g.put(s.leaf, 14, 29, sway * 2 - 0.45 * w + 0.25 * m.tired); g.put(s.leaf, -14, 29, -sway * 2 + 0.45 * w - 0.25 * m.tired, -1, 1)
  g.put(s.petals, 0, 0, sway + m.aimX * 0.05 * spit, 1 - 0.1 * w + 0.12 * spit, 1 + 0.06 * w - 0.05 * spit)
  // It draws back and swells, then throws its whole head forward.
  const lean = spit * 9 - w * 5, bx = m.aimX * lean, by = m.aimY * lean * 0.8 + breath * 0.9 + 4 * m.tired + 3 * m.sleep - 3 * w
  g.push(bx, by + 2, m.aimX * 0.12 * (spit - w * 0.5) + m.dizzy * 0.12 * Math.sin(m.t * 7), 1 + 0.07 * w - 0.07 * spit, 1 - 0.02 * breath + 0.05 * w + 0.05 * spit)
  g.put(s.body, 0, 0)
  for (let i = -1; i <= 1; i += 2) {
    g.put(s.lid, i * 17, -23, i * 0.15, i, 1)
    eye(g, b, m, i * 17 + 0.5, -24, 1.02, kind, i < 0 && kind === 'angry' ? 0 : 0)
  }
  if (w > 0.05) for (let i = -1; i <= 1; i += 2) g.put(s.cheek, i * (22 + 6 * w), 2, 0, i * (0.35 + 0.75 * w), 0.35 + 0.75 * w)
  if (spit > 0.3) g.put(s.open, m.aimX * 13, 1 + m.aimY * 11, m.aimX * 0.2, 0.82 + 0.4 * spit * (1 - m.k * 0.6), 0.82 + 0.4 * spit * (1 - m.k * 0.6))
  else if (w > 0.1) { g.put(s.sac, 0, 17, 0, 0.4 + 0.75 * w, 0.4 + 0.75 * w); g.put(s.purse, m.aimX * 11 * w, 1 + m.aimY * 8 * w, 0, 0.7 + 0.45 * w, 0.7 + 0.45 * w) }
  else g.put(s.shut, 0, 0, 0, 1, m.tired > 0.4 || m.dizzy > 0.4 ? -0.8 : 1)
  g.pop()
  g.put(s.front, 0, 0, -sway, 1 + 0.03 * w, 1)
  for (let i = -1; i <= 1; i += 2) g.put(s.hand, i * 21, 11 - 2 * w + by * 0.3, i * -0.15, i, 1)
}

// --- the moth ---------------------------------------------------------------------------------

interface Moth { fore: Take; hind: Take; body: Take; head: Take; feeler: Take }

function bakeMoth(at: Atlas): Moth {
  return {
    fore: takes(at, 2, 701, 68, 58, PX, (c, r) => {
      const p = curve([0, 2, 4, -8, 18, -24, 38, -38, 57, -41, 57, -41, 59, -28, 52, -20, 55, -9, 47, -5, 47, 3, 37, 3, 33, 10, 20, 8, 6, 8], true)
      skin(c, p, RED, r, { deep: 6, line: 3, angle: -0.6 })
      inside(c, p, () => {
        for (let i = 0; i < 7; i++) { const t = -0.82 + i * 0.16; inkLine(c, [6, 0, 6 + Math.cos(t) * 20, Math.sin(t) * 20, 6 + Math.cos(t) * 60, Math.sin(t) * 60], 1.3, { rand: r, taper: [0.1, 0.4], a: 0.85 }) }
        crayonLine(c, [30, -41, 45, -27, 47, -10, 34, 8], 5.5, { rand: r, color: WINE.base, press: 0.9, taper: 0.1 })
      })
      // An eye that is none. It stares all the same.
      const e = blobPts(35, -16, 9.4, 9.4, 0.04, r)
      flat(c, e, C.chalk); contour(c, e, 2.8, { rand: r, shade: 0.4 })
      flat(c, blobPts(36, -15, 5, 5.6, 0.06, r), C.ink); flat(c, blobPts(34, -17.4, 1.6, 1.6, 0.05, r), C.chalk)
      inkLine(c, [23, -24, 32, -28, 46, -22], 3, { rand: r, taper: 0.3 })
    }, 0.06, 0.78),
    hind: takes(at, 2, 702, 48, 46, PX, (c, r) => {
      const p = curve([0, -4, 16, -4, 34, 2, 41, 12, 34, 17, 36, 26, 26, 27, 23, 37, 14, 33, 6, 18], true)
      skin(c, p, WINE, r, { deep: 6, line: 2.8, angle: 0.6 })
      const e = blobPts(23, 12, 5, 5, 0.05, r); flat(c, e, RED.lit); contour(c, e, 2, { rand: r }); flat(c, blobPts(23.4, 12.4, 2.2, 2.4, 0.05, r), C.ink)
    }, 0.06, 0.14),
    body: takes(at, 2, 703, 40, 58, PX, (c, r) => {
      const p = curve([-7, -4, 7, -4, 9.5, 9, 7, 24, 0, 34, 0, 34, -7, 24, -9.5, 9], true)
      skin(c, p, RED, r, { deep: 5, line: 2.8 })
      inside(c, p, () => { for (let i = 0; i < 4; i++) inkLine(c, [-10, 6 + i * 6.4, 0, 9 + i * 6.4, 10, 5.6 + i * 6.4], 3 - i * 0.4, { rand: r, taper: 0.1 }) })
      // A collar of fur, far too warm for the season.
      const ring = arcPts(0, 0, 8.5, 6.5, 0, TAU, 0, 1.5)
      fur(c, ring, 2.2, 8, 0.25, 3.4, r); fur(c, ring, 2.4, 6.5, 0.2, 3, r, PINK.lit, true); flat(c, blobPts(0, 0, 8, 6.5, 0.05, r), PINK.lit)
    }, 0.5, 0.26),
    head: takes(at, 2, 704, 36, 34, PX, (c, r) => {
      const p = curve([-13, 0, -11.5, -9, -4, -13, 4, -13, 11.5, -9, 13, 0, 9, 9, 0, 12.4, -9, 9], true)
      skin(c, p, RED, r, { deep: 5, line: 3 })
      inkLine(c, [-5, 7.4, -1, 6, 4.6, 7.6], 1.9, { rand: r }); flat(c, [1.4, 6.6, 4.4, 7.2, 3.2, 11.4], C.chalk); flat(c, [-4.2, 7, -1.6, 6.2, -3, 10], C.chalk)
    }),
    feeler: takes(at, 2, 705, 30, 34, PX, (c, r) => {
      const p = curve([0, 0, 3, -12, 11, -22, 20, -26], false)
      for (let i = 6; i < p.length - 2; i += 4) { const x = p[i]!, y = p[i + 1]!, k = Math.sin((i / p.length) * 3) * 5.5 + 1.5; inkLine(c, [x, y, x - k * 0.9, y - k * 0.9], 1.6, { rand: r, taper: [0.1, 0.7] }); inkLine(c, [x, y, x + k, y + k * 0.45], 1.6, { rand: r, taper: [0.1, 0.7] }) }
      inkLine(c, p, 2.5, { rand: r, taper: [0.1, 0.4] })
    }, 0.16, 0.9),
  }
}

function poseMoth(g: Rig, b: Beasts, _e: Enemy, m: Mood): void {
  const s = b.moth, kind = look(m), limp = Math.max(m.tired, m.dizzy)
  g.parts = 10
  // Wings beat by getting narrow and wide again; folded back they make it an arrow.
  const beat = Math.sin(m.t * (limp > 0.3 ? 13 : 23)), wide = m.hit > 0.4 ? 0.5 : 0.74 + 0.3 * beat - 0.12 * limp + 0.16 * m.wind, fold = 0.95 * m.hit - 0.42 * m.wind + 0.3 * limp - 0.14 * beat * (1 - m.hit)
  for (let i = -1; i <= 1; i += 2) {
    g.push(i * 4, 2, 0, i, 1)
    g.put(s.hind, 0, 2, fold * 0.7 + 0.1, wide, 1); g.put(s.fore, 0, -2, fold, wide, 1 + 0.14 * m.hit)
    g.pop()
  }
  g.put(s.body, 0, 1, 0.08 * Math.sin(m.t * 3), 1, 1 + 0.12 * m.hit)
  g.push(0, -12 + 2.5 * limp - beat * 1.2 * (1 - m.hit), m.dizzy * 0.25 * Math.sin(m.t * 7) + m.lookX * 0.07)
  for (let i = -1; i <= 1; i += 2) g.put(s.feeler, i * 5, -10, i * (0.12 * Math.sin(m.t * 2.6) + 0.6 * m.hit + 0.5 * limp - 0.25 * m.wind), i, 1)
  g.put(s.head, 0, 0)
  for (let i = -1; i <= 1; i += 2) {
    if (i < 0) { g.push(-6, -1.5, 0, -1, 1); g.put(b.eyes[kind], 0, 0, 0, 0.84, 0.84); g.pop() } else g.put(b.eyes[kind], 6, -1.5, 0, 0.84, 0.84)
    if (kind === 'calm' || kind === 'angry' || kind === 'tired') g.put(b.eyes.pupil, i * 6 + m.lookX * 2.4, -1.5 + m.lookY * 1.8 + (kind === 'calm' ? 0.5 : 2), 0, 0.84, 0.84)
  }
  g.pop()
}

// --- the jointed figure ------------------------------------------------------------------------
// From the artist's own desk, and drawn in ink because it means no harm. In the air it hangs on strings.

interface Doll { head: Take; face: Take; ouch: Take; chest: Take; hips: Take; upper: Take; lower: Take; thigh: Take; shin: Take; stand: Take; bar: Take; string: Take }

function bakeDoll(at: Atlas): Doll {
  const limb = (seed: number, long: number, w: number, end: (c: Ctx, r: Rand) => void): Take => takes(at, 2, seed, 22, long + 16, PX, (c, r) => {
    const p = curve([-w * 0.75, 0, -w, long * 0.4, -w * 0.6, long, w * 0.6, long, w, long * 0.4, w * 0.75, 0], true)
    skin(c, p, WOOD, r, { deep: 3, line: 2.3, angle: -1.4, ink: 0.6 })
    end(c, r)
  }, 0.5, 6 / (long + 16))
  const ball = (c: Ctx, r: Rand, x: number, y: number, s: number): void => { const p = blobPts(x, y, s, s, 0.04, r); flat(c, p, WOOD.ground); contour(c, p, 2, { rand: r }); flat(c, blobPts(x - s * 0.25, y - s * 0.3, s * 0.3, s * 0.3, 0.05, r), C.chalk) }
  return {
    head: takes(at, 2, 801, 38, 44, PX, (c, r) => {
      const p = curve([0, -18, 10, -14, 13.5, -3, 10, 9, 3, 15, -3, 15, -10, 9, -13.5, -3, -10, -14], true)
      skin(c, p, WOOD, r, { deep: 6, line: 3, angle: -1.2 })
      inside(c, p, () => { inkLine(c, [-14, -2.4, 0, 0.8, 14, -2.6], 1, { rand: r, a: 0.6, taper: 0.05 }); inkLine(c, [1, -18, 3, -2, 1.6, 15], 1, { rand: r, a: 0.6, taper: 0.05 }); for (let i = 0; i < 3; i++) inkLine(c, [-9 + i * 2, -13 + i * 3, -11 + i * 1.5, -4 + i * 3, -8 + i, 6], 0.8, { rand: r, a: 0.45, color: WOOD.dark }) })
    }),
    face: takes(at, 2, 802, 28, 24, 3, (c, r) => {
      // Someone could not resist.
      flat(c, blobPts(-4.5, -2, 2, 2.7, 0.08, r), C.ink); flat(c, blobPts(6.5, -2.4, 2, 2.7, 0.08, r), C.ink)
      inkLine(c, [-5, 4.4, 0, 8, 6, 7.2, 9, 3.6], 1.9, { rand: r, taper: 0.2 })
    }),
    ouch: takes(at, 2, 803, 28, 24, 3, (c, r) => {
      for (const x of [-4.5, 6.5]) { inkLine(c, [x - 3, -5, x + 3, 0.6], 1.9, { rand: r, taper: 0.15 }); inkLine(c, [x + 3, -5, x - 3, 0.6], 1.9, { rand: r, taper: 0.15 }) }
      contour(c, blobPts(1.4, 6.4, 2.6, 3, 0.08, r), 1.8, { rand: r, shade: 0.2 })
    }),
    chest: takes(at, 2, 804, 44, 42, PX, (c, r) => {
      const p = curve([-13, -13, 0, -15, 13, -13, 16, -5, 10, 9, 6, 15, -6, 15, -10, 9, -16, -5], true)
      skin(c, p, WOOD, r, { deep: 6, line: 3, angle: -1.2 })
      // The mark to aim at, in red.
      crayonLine(c, arcPts(0, -1, 8.4, 8, 0.4, 7), 2.6, { rand: r, color: C.enemy, press: 1 }); crayonLine(c, arcPts(0, -1, 2.4, 2.4, 0, 6.6), 3, { rand: r, color: C.enemy, press: 1 })
    }),
    hips: takes(at, 2, 805, 36, 26, PX, (c, r) => { ball(c, r, 0, -7, 4.6); skin(c, curve([-10, -4, 10, -4, 12, 4, 7, 9, -7, 9, -12, 4], true), WOOD, r, { deep: 4, line: 2.8 }) }),
    upper: limb(806, 15, 4.6, (c, r) => { ball(c, r, 0, 0, 4.4) }),
    lower: limb(807, 14, 4, (c, r) => { ball(c, r, 0, 0, 3.6); skin(c, blobPts(0, 17.4, 4.4, 5, 0.05, r), WOOD, r, { deep: 2, line: 2.1 }) }),
    thigh: limb(808, 15, 5.2, (c, r) => ball(c, r, 0, 0, 4.4)),
    shin: limb(809, 13, 4.4, (c, r) => { ball(c, r, 0, 0, 3.8); skin(c, curve([-3.6, 12, 3, 12, 8.6, 16.4, 8, 19.6, -4, 19.6], true), WOOD, r, { deep: 2, line: 2.2 }) }),
    stand: takes(at, 2, 810, 60, 62, PX, (c, r) => {
      inkLine(c, [-3, 26, -4, 0, 0, -20], 3.6, { rand: r, taper: 0.05 }); chalkLine(c, [-4, 22, -5, 0], 1.2, { rand: r })
      const p = curve([-26, 29, -20, 25, 0, 23.5, 20, 25, 26, 29, 20, 33.4, 0, 34.4, -20, 33.4], true)
      skin(c, p, WOOD, r, { deep: 4, line: 3 })
    }, 0.5, 0.42),
    bar: takes(at, 2, 811, 70, 20, PX, (c, r) => {
      skin(c, curve([-31, -3, 0, -4, 31, -3, 31.6, 3, 0, 3.4, -31.6, 3], true), WOOD, r, { deep: 3, line: 2.6 }); inkLine(c, [0, -4, 0, 4], 6, { rand: r, taper: 0 })
    }),
    string: takes(at, 2, 812, 5, 104, 2, (c, r) => inkLine(c, [0, 1, 0.5, 50, 0, 101], 1.5, { rand: r, taper: 0.02 }), 0.5, 0.01),
  }
}

/** A string from a joint of the figure up to the bar. */
function tie(g: Rig, d: Doll, x0: number, y0: number, x1: number, y1: number): void {
  const dx = x1 - x0, dy = y1 - y0
  g.put(d.string, x0, y0, Math.atan2(-dx, dy), 1, Math.hypot(dx, dy) / 100)
}

function poseDoll(g: Rig, b: Beasts, e: Enemy, m: Mood): void {
  const d = b.doll, air = e.ai.air === 1, sore = m.hurt > 0.1 || e.act === 'stagger' ? 1 : 0, f = m.t
  g.parts = 14
  const flail = sore * Math.sin(f * 24), idle = Math.sin(f * 1.9)
  // Hands: one on the hip, the other raised in greeting; thrown up when it is hit; held by strings in the air.
  const arm = (s: number): [number, number] => sore ? [s * (1.9 + 0.5 * flail * s), s * (0.7 + 0.5 * flail)] : air ? [s * (1.15 + 0.1 * idle), s * 0.5] : s > 0 ? [0.75 + 0.05 * idle, 1.75 + 0.12 * idle] : [-0.8 - 0.04 * idle, 1.6]
  const nodY = -29 + 0.6 * idle + 2 * sore, hx = sore * 2
  if (air) {
    const by = -104
    g.put(d.bar, 0, by, 0.05 * idle + 0.12 * flail)
    tie(g, d, -4, by, hx, nodY - 15); tie(g, d, -28, by, -28.5, -10); tie(g, d, 28, by, 28.5, -10)
  } else g.put(d.stand, 0, 0)
  const leg = (s: number): void => {
    // Standing it bends its knees like a wrestler; hanging they swing.
    const t = air ? s * (0.16 + 0.08 * Math.sin(f * 2.3 + s)) + sore * s * 0.5 : s * (0.95 + 0.1 * sore), k = air ? s * 0.2 - 0.3 : t + sore * 0.15 * flail
    g.push(s * 6.5, 12, -t); g.put(d.thigh, 0, 0); g.push(0, 15, k); g.put(d.shin, 0, 0, 0, s, air ? 1 : 0.72); g.pop(); g.pop()
  }
  const reachArm = (s: number): void => {
    const [u, l] = arm(s)
    g.push(s * 14.5, -15, -u); g.put(d.upper, 0, 0); g.push(0, 15, -l); g.put(d.lower, 0, 0); g.pop(); g.pop()
  }
  leg(-1); leg(1)
  reachArm(-1)
  g.put(d.hips, 0, 12)
  g.put(d.chest, 0, -5, 0.03 * idle)
  reachArm(1)
  g.push(hx, nodY, 0.05 * idle + sore * 0.25 * flail)
  g.put(d.head, 0, 0); g.put(sore ? d.ouch : d.face, 0, 0)
  g.pop()
}


