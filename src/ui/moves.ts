// The Moves page: what each special move is called, how it is done, and a small brush drawing of it.
// The moves themselves are in src/sim/moves.ts.
import { Moves } from '../sim/moves.ts'
import { along, CHALK, dice, INK, path, picture, RED, stroke, type Dice, type P } from './brush.ts'

const W = 170, H = 104

interface Move { name: string; how(): string; press: 'jump' | 'strike'; both?: boolean; draw(r: Dice): string }

// ---- what the drawings are made of ----

const line = (r: Dice, pts: P[], w = 2.6, color = INK, dry = 0.2): string => path(stroke(r, pts, { w, from: 0.6, to: 0.4, dry, n: Math.max(12, pts.length * 7) }), color)
const round = (x: number, y: number, k: number): P[] => Array.from({ length: 22 }, (_, i): P => { const a = (i / 22) * Math.PI * 2; return [x + Math.cos(a) * k, y + Math.sin(a) * k] })
const blob = (x: number, y: number, k: number, color: string): string => path(`M${round(x, y, k).map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, color)

const ink = (r: Dice, x: number, y: number): string => blob(x, y, 12, INK) + line(r, [[x - 7, y - 2], [x - 5, y - 6.5], [x, y - 8]], 2.4, CHALK)
const chalk = (r: Dice, x: number, y: number): string =>
  blob(x, y, 12, CHALK) + path(stroke(r, [...round(x, y, 12), ...round(x, y, 12).slice(0, 2)], { w: 2.6, dry: 0.2, n: 60 })) + [0, 1, 2].map((i) => line(r, [[x + 9.5 - i * 3, y + 4 + i * 2.6], [x + 4.5 - i * 2.4, y + 2.5 + i * 1.8]], 1.4)).join('')

/** The way something flies: broken brush marks, then a head. */
function way(r: Dice, pts: P[], color = INK): string {
  const n = 80, all = along(pts, n), step = 13
  let out = ''
  for (let i = 0; i < n - 6; i += step) out += line(r, [all[i]!, all[Math.min(n, i + 4)]!, all[Math.min(n, i + 8)]!], 2.8, color, 0)
  const [x, y] = all[n]!, [bx, by] = all[n - 5]!, a = Math.atan2(y - by, x - bx)
  for (const s of [-1, 1]) out += line(r, [[x, y], [x - Math.cos(a + s * 0.55) * 11, y - Math.sin(a + s * 0.55) * 11]], 3.2, color, 0)
  return out
}

const floor = (r: Dice, x0 = 6, x1 = W - 6, y = 88): string =>
  line(r, [[x0, y], [(x0 + x1) / 2, y + 1], [x1, y - 0.5]], 3.4) + Array.from({ length: Math.floor((x1 - x0) / 17) }, (_, i) => { const x = x0 + 12 + i * 17 + r() * 5; return line(r, [[x, y + 4], [x - 5 - r() * 3, y + 11 + r() * 3]], 1.3, INK, 0) }).join('')

const beast = (r: Dice, x: number, y: number): string => {
  // round and round with the crayon, spikes on top, two cross eyes
  const pts = Array.from({ length: 34 }, (_, i): P => { const a = i * 0.62, k = 11 - i * 0.16 + (r() - 0.5) * 2; return [x + Math.cos(a) * k, y + Math.sin(a) * k] })
  return line(r, pts, 3, RED, 0.6) + [-7, 0, 7].map((d) => line(r, [[x + d, y - 9], [x + d * 1.3, y - 18]], 2.6, RED)).join('') + blob(x - 4, y - 1, 1.8, INK) + blob(x + 4, y - 1, 1.8, INK)
}

const burst = (r: Dice, x: number, y: number, from: number, to: number, k0: number, k1: number, n: number, color = INK): string =>
  Array.from({ length: n }, (_, i) => { const a = from + (to - from) * (i / (n - 1)), e = k1 * (0.8 + r() * 0.35); return line(r, [[x + Math.cos(a) * k0, y + Math.sin(a) * k0], [x + Math.cos(a) * e, y + Math.sin(a) * e]], 2.4, color, 0) }).join('')

// ---- the moves ----

export const MOVES: Move[] = [
  { name: 'Stomp', press: 'strike', how: () => 'Strike with the ball on top. It bounces up and slams the other into the floor.',
    draw: (r) => floor(r) + burst(r, 66, 78, Math.PI * 1.02, Math.PI * 1.24, 18, 38, 4) + burst(r, 66, 78, Math.PI * 1.76, Math.PI * 1.98, 18, 38, 4) + chalk(r, 66, 75) + way(r, [[66, 14], [67, 36], [66, 58]]) + ink(r, 124, 20) + way(r, [[86, 56], [106, 50], [119, 38]]) },
  { name: 'Skip', press: 'jump', how: () => 'Jump as a launched ball touches the floor. It skims on, faster.',
    draw: (r) => floor(r) + way(r, [[14, 18], [34, 42], [52, 66]]) + chalk(r, 63, 75) + burst(r, 63, 88, Math.PI * 1.05, Math.PI * 1.3, 17, 28, 3) + way(r, [[80, 66], [108, 50], [132, 54], [156, 74]]) },
  { name: 'Wall kick', press: 'jump', how: () => 'Jump as a launched ball touches a wall. It kicks off upwards.',
    draw: (r) => line(r, [[146, 6], [147, 50], [146, 98]], 3.4) + [18, 36, 54, 72, 90].map((y) => line(r, [[150, y], [158, y - 7]], 1.3, INK, 0)).join('') + way(r, [[16, 84], [64, 76], [112, 66]]) + ink(r, 132, 61) + way(r, [[121, 44], [102, 24], [80, 12]]) },
  { name: 'Drive', press: 'strike', how: () => 'Strike the same ball again before it touches anything. It goes straight through enemies.',
    draw: (r) => ink(r, 18, 54) + way(r, [[34, 54], [42, 53], [51, 54]]) + chalk(r, 66, 54) + beast(r, 100, 54) + beast(r, 131, 54) + way(r, [[80, 54], [118, 53], [163, 54]]) },
  { name: 'Twin leap', press: 'jump', both: true, how: () => 'Jump with both balls while they are close. Both go twice as high.',
    draw: (r) => floor(r) + ink(r, 62, 20) + chalk(r, 108, 20) + way(r, [[62, 82], [61, 62], [62, 38]]) + way(r, [[108, 82], [109, 62], [108, 38]]) },
  { name: 'Whirl', press: 'strike', both: true, how: () => `Strike with both in a rally of ${Moves.whirlAt} or more. They spin until you press for one of them, and that one flies off.`,
    draw: (r) => {
      const at = (a: number): P => [85 + Math.cos(a) * 33, 53 + Math.sin(a) * 33]
      const turn = (a: number) => way(r, [0, 0.45, 0.9, 1.35, 1.8, 2.2].map((d) => at(a + d)))
      return turn(-2.7) + turn(0.44) + ink(r, ...at(Math.PI)) + chalk(r, ...at(0)) + burst(r, 85, 53, 0, Math.PI * 1.75, 6, 13, 8)
    } },
]

const drawn = new Map<string, string>()
/** Drawn when first looked at, then kept. */
export function drawing(name: string): string {
  let d = drawn.get(name)
  if (!d) drawn.set(name, d = picture(W, H, MOVES.find((m) => m.name === name)!.draw(dice(name.length * 7)), false))
  return d
}
