// The greybox test room, left to right: move, cross, climb, bank, squeeze, parry, fight.
// The floor is y = 0 and up is negative. Marks on the walls are 100 units apart.

import type { Decor, DecorKind, EnemyKind, Solid, SolidKind } from './types.ts'

export interface Room {
  solids: Solid[]
  enemies: { kind: EnemyKind; x: number; y: number }[]
  bells: { x: number; y: number; r?: number; great?: boolean }[]
  checkpoints: { x: number; y: number }[]
  signs: { x: number; y: number; w: number; h: number; text: string; volley?: string }[]
  bounds: { x0: number; y0: number; x1: number; y1: number }
  spawn: { x: number; y: number }
  place?: 'test' | 'well'
  decor?: Decor[]
  tales?: { x: number; y: number; w: number; h: number; kind: 'place' | 'carved' | 'talk'; who?: string; lines: string[] }[]
  /** Where the giant stands and works, and the walls of its room. */
  giant?: { x: number; y: number; x0: number; x1: number }
}

export const decor = (kind: DecorKind, x: number, y: number, size = 1, flip = false, w?: number): Decor => ({ kind, x, y, size, flip, w })

let id = 0
export const restart = (): void => { id = 0 }
export function poly(kind: SolidKind, ...pts: number[]): Solid {
  const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1)
  return { id: ++id, kind, pts, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), on: kind !== 'gate', hp: 1 }
}
export const box = (x0: number, y0: number, x1: number, y1: number, kind: SolidKind = 'solid'): Solid => poly(kind, x0, y0, x1, y0, x1, y1, x0, y1)

const DEEP = 700, TOP = -1500, END = 8400

export function testRoom(): Room {
  id = 0
  const floor = (x0: number, x1: number, y = 0): Solid => box(x0, y, x1, DEEP)
  return {
    bounds: { x0: -200, y0: TOP, x1: END, y1: 520 },
    spawn: { x: 260, y: -30 },
    solids: [
      box(-400, TOP - 200, 0, DEEP), box(END - 200, TOP - 200, END + 200, DEEP), box(-400, TOP - 200, END + 200, TOP),

      // 1. Move: open floor with something soft to hit.
      floor(0, 1500),
      box(1040, -170, 1240, -140, 'ledge'),
      // 2. Cross: a gap no jump can clear, then a wider one with a post in it.
      floor(1800, 2640), floor(2960, 3020, 60), floor(3360, 3700),
      // 3. Climb: a wall twice as high as a jump, with a ledge inside to turn round on.
      floor(3700, 4160, -340), box(3410, -220, 3550, -192, 'ledge'), box(3820, -640, 4040, -612, 'ledge'),
      // 4. Bank: the target sits behind a post, and only a shot off the slanted ceiling or the back wall gets there.
      floor(4160, 4900),
      box(4530, -250, 4580, 0), poly('solid', 4300, -760, 4800, -760, 4800, -560, 4640, -560),
      floor(4900, 4960, -430),
      // 5. Squeeze: a low passage with crates in the way, down a slope into a bowl.
      floor(4960, 5400, -430), box(5060, -900, 5560, -530), box(5220, -500, 5290, -430, 'crate'), box(5310, -500, 5380, -430, 'crate'),
      poly('solid', 5400, -430, 5820, 0, 5820, DEEP, 5400, DEEP), floor(5820, 6160),
      // 6. Parry: a spitter on a block, with a low wall to hide behind.
      box(5960, -90, 6000, 0), floor(6160, 6520), box(6380, -130, 6520, 0),
      // 7. Fight: an arena with walls to bounce off, ledges at two heights, spikes and gates.
      floor(6520, END),
      box(6600, -700, 6660, 0, 'gate'), box(6600, TOP, 6660, -700),
      box(6880, -230, 7160, -202, 'ledge'), box(7640, -230, 7920, -202, 'ledge'), box(7260, -430, 7540, -402, 'ledge'),
      poly('hazard', 8200, -430, 8200, -270, 8164, -296, 8176, -322, 8164, -350, 8176, -376, 8164, -404),
    ],
    enemies: [
      { kind: 'dummy', x: 900, y: -40 }, { kind: 'dummy', x: 1140, y: -330 }, { kind: 'dummy', x: 1360, y: -40 },
      { kind: 'dummy', x: 3160, y: -230 },
      { kind: 'dummy', x: 4730, y: -40 },
      { kind: 'spitter', x: 6450, y: -170 },
    ],
    bells: [{ x: 7400, y: -150 }],
    checkpoints: [{ x: 1900, y: 0 }, { x: 4260, y: 0 }, { x: 5880, y: 0 }, { x: 6760, y: 0 }],
    signs: [
      { x: 0, y: -600, w: 720, h: 640, text: 'Ink: {inkJump} jump, {inkStrike} strike Chalk|Chalk: {chalkJump} jump, {chalkStrike} strike Ink' },
      { x: 760, y: -600, w: 700, h: 640, text: 'A launched ball hits hard. Strike with both at once, {inkStrike} and {chalkStrike}, for double damage to whoever is in the middle' },
      { x: 1400, y: -500, w: 480, h: 900, text: 'Launch one ball across, then strike with the other to follow|{freeze} stops time: give orders, then press it again' },
      { x: 1900, y: -500, w: 740, h: 540, text: 'Jump just as a launched ball touches the floor and it skips on, faster' },
      { x: 3360, y: -900, w: 700, h: 940, text: 'Jump with one ball, then strike it from below to send it up|Jump as a launched ball touches a wall and it kicks off upward' },
      { x: 4200, y: -700, w: 700, h: 740, text: 'Launched balls bounce off walls. Bank one round the post' },
      { x: 5830, y: -500, w: 560, h: 540, text: 'Launch a ball into a shot just as it arrives to send it back' },
      { x: 6800, y: -600, w: 1200, h: 640, text: 'Ring the bell to start a fight' },
    ],
  }
}
