// The greybox test room, left to right: move, cross, climb, bank, squeeze, parry, fight.
// The floor is y = 0 and up is negative. Marks on the walls are 100 units apart.

import type { Decor, DecorKind, EnemyKind, Solid, SolidKind } from './types.ts'

export interface Room {
  solids: Solid[]
  enemies: { kind: EnemyKind; x: number; y: number }[]
  bells: { x: number; y: number; r?: number; great?: boolean }[]
  checkpoints: { x: number; y: number }[]
  signs: { x: number; y: number; w: number; h: number; text: string }[]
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

const DEEP = 700, TOP = -1500, END = 11260

/** sides: the version with a direction for each button, so the prompts say that instead. */
export function testRoom(sides = false): Room {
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
      // 2. Cross: a gap for a flat shot, then one only a high shot clears. Every platform is as long as a shot carries,
      // so a good one stays on it.
      floor(1800, 3000), floor(3600, 4620),
      // 3. Climb: the same move three times, against a low wall, a middle one, and one twice as high as a jump.
      floor(4620, 5420, -130), floor(5420, 6220, -350), floor(6220, 7020, -690),
      // 4. Bank: the target sits behind a post, and only a shot off the slanted ceiling or the back wall gets there.
      floor(7020, 7760),
      box(7390, -250, 7440, 0), poly('solid', 7160, -760, 7660, -760, 7660, -560, 7500, -560),
      floor(7760, 7820, -430),
      // 5. Squeeze: a low passage with crates in the way, down a slope into a bowl.
      floor(7820, 8260, -430), box(7920, -900, 8420, -530), box(8080, -500, 8150, -430, 'crate'), box(8170, -500, 8240, -430, 'crate'),
      poly('solid', 8260, -430, 8680, 0, 8680, DEEP, 8260, DEEP), floor(8680, 9020),
      // 6. Parry: a spitter on a block, with a low wall to hide behind.
      box(8820, -90, 8860, 0), floor(9020, 9380), box(9240, -130, 9380, 0),
      // 7. Fight: an arena with walls to bounce off, ledges at two heights, spikes and gates.
      floor(9380, END),
      box(9460, -700, 9520, 0, 'gate'), box(9460, TOP, 9520, -700),
      box(9740, -230, 10020, -202, 'ledge'), box(10500, -230, 10780, -202, 'ledge'), box(10120, -430, 10400, -402, 'ledge'),
      poly('hazard', 11060, -430, 11060, -270, 11024, -296, 11036, -322, 11024, -350, 11036, -376, 11024, -404),
    ],
    enemies: [
      { kind: 'dummy', x: 900, y: -40 }, { kind: 'dummy', x: 1140, y: -330 }, { kind: 'dummy', x: 1360, y: -40 },
      { kind: 'dummy', x: 3300, y: -300 },
      { kind: 'dummy', x: 7590, y: -40 },
      { kind: 'spitter', x: 9310, y: -170 },
    ],
    bells: [{ x: 10260, y: -150 }],
    checkpoints: [{ x: 1900, y: 0 }, { x: 3720, y: 0 }, { x: 4760, y: -130 }, { x: 5560, y: -350 }, { x: 6360, y: -690 }, { x: 7120, y: 0 }, { x: 8740, y: 0 }, { x: 9620, y: 0 }],
    signs: [
      { x: 0, y: -600, w: 720, h: 640, text: sides ? 'Ink sends Chalk to the right: {inkStrike} flat, {inkJump} high|Chalk sends Ink to the left: {chalkStrike} flat, {chalkJump} high' : 'Ink: {inkJump} jump, {inkStrike} strike Chalk|Chalk: {chalkJump} jump, {chalkStrike} strike Ink' },
      { x: 760, y: -600, w: 600, h: 640, text: sides ? 'A struck ball hits hard. {inkStrike} and {chalkStrike} at once do double damage to whoever is in the middle' : 'A launched ball hits hard. Strike with both at once, {inkStrike} and {chalkStrike}, for double damage to whoever is in the middle' },
      { x: 1400, y: -500, w: 480, h: 900, text: sides ? 'Send Chalk across, then once more and Ink follows|{freeze} stops time while you think' : 'Launch one ball across, then strike with the other to follow|{freeze} stops time: give orders, then press it again' },
      { x: 1900, y: -500, w: 700, h: 540, text: sides ? 'Strike again in the air to keep a ball going' : 'Jump just as a launched ball touches the floor and it skips on, faster' },
      { x: 2700, y: -500, w: 640, h: 900, text: sides ? 'Wide: send it high' : 'Too wide for a flat shot. Strike a ball in the air from below and it flies high and far' },
      { x: 3780, y: -500, w: 840, h: 540, text: sides ? 'A high one runs up the wall' : 'Jump with the ball next to the wall, then strike it from below while it is up' },
      { x: 4660, y: -700, w: 740, h: 560, text: sides ? 'A high one runs up the wall' : 'The closer the two are, the steeper the shot. A steep one runs up the wall' },
      { x: 7060, y: -700, w: 700, h: 740, text: sides ? 'Flat shots bounce off walls. Bank one round the post' : 'Flat shots bounce off walls. Bank one round the post|Jump as a launched ball touches a wall and it kicks off upward' },
      { x: 8690, y: -500, w: 560, h: 540, text: sides ? 'Launch a ball into a shot just as it arrives to send it back' : 'Launch a ball into a shot just as it arrives to send it back' },
      { x: 9660, y: -600, w: 1200, h: 640, text: 'Ring the bell to start a fight' },
    ],
  }
}
