// The Well, the first place of the story (STORY.md). From the bottom, where the two halves of the clapper
// were thrown, along the silt halls and up past the listeners, to the water-drawer and the first bell.
// y = 0 is the bottom and up is negative. Every platform is at least as long as a shot carries.

import { box, decor, poly, restart, type Room } from '../sim/room.ts'

const DEEP = 900, TOP = -2700, END = 12300

export function well(): Room {
  restart()
  const floor = (x0: number, x1: number, y = 0): ReturnType<typeof box> => box(x0, y, x1, DEEP)
  const winders = box(6420, -1400, 6480, -690, 'gate')
  winders.on = true // his is shut until he is beaten or his wheel runs backwards; the giant's shut behind the balls
  return {
    place: 'well',
    bounds: { x0: -120, y0: TOP, x1: END, y1: 620 },
    spawn: { x: 420, y: 0 },
    solids: [
      box(-500, TOP - 300, 0, DEEP), box(END - 120, TOP - 300, END + 400, DEEP),
      // 1. The bottom. Nothing here but the two of them. A low step, then a higher one.
      floor(0, 1500), box(1040, -70, 1500, 0), poly('solid', 0, -1500, 900, -1500, 760, -1180, 420, -900, 0, -760),
      // 2. The silt halls: a gap for a flat shot, then a hall with a dredger at work, then one with two.
      floor(1500, 2050), floor(2420, 4100), box(3560, -130, 4100, 0),
      poly('solid', 1500, -1500, 4100, -1500, 4100, -640, 3500, -560, 2700, -620, 2300, -700, 1700, -900),
      // 3. The stair: three walls, each higher than the last, with a ledge to rest on.
      floor(4100, 4900, -130), floor(4900, 5700, -350), floor(5700, 6700, -690), box(5080, -560, 5360, -532, 'ledge'),
      // 4. The winder's hall: his gate bars the way until the wheel runs backwards.
      winders, poly('solid', 5900, -2000, 7000, -2000, 7000, -1400, 6200, -1400), floor(6700, 7100, -690),
      // 5. The listeners' gallery: high up and open below, crossed from ledge to ledge.
      box(7360, -760, 7760, -728, 'ledge'), box(8020, -880, 8420, -848, 'ledge'), floor(7100, 8600, 260), floor(8600, 9500, -690),
      box(7640, -1080, 7900, -1052, 'ledge'),
      // Whoever falls lands softly and climbs back: a detour, not a punishment.
      box(7110, 20, 7400, 48, 'ledge'), box(7480, -220, 7780, -192, 'ledge'), box(7110, -470, 7400, -442, 'ledge'),
      // 6. A place to rest, then the shaft of the water-drawer, tall enough for him to stand.
      poly('solid', 8760, -1500, 9500, -1500, 9500, -1060, 9100, -1000, 8760, -1120),
      box(9440, -1060, 9500, -690, 'gate'), floor(9500, 11100, -560), box(11100, -1060, 11160, -690, 'gate'),
      poly('solid', 11100, TOP, 11700, TOP, 11700, -1060, 11100, -1060), poly('solid', 9300, TOP, 9500, TOP, 9500, -1500, 9300, -1500),
      // 7. The bell.
      floor(11100, END, -690),
    ],
    enemies: [
      { kind: 'dredger', x: 3000, y: -40 },
      { kind: 'dredger', x: 4400, y: -170 }, { kind: 'listener', x: 4600, y: -520 },
      { kind: 'winder', x: 6200, y: -740 },
      { kind: 'listener', x: 7560, y: -1150 }, { kind: 'listener', x: 8220, y: -1180 },
      { kind: 'dredger', x: 7800, y: 210 },
    ],
    giant: { x: 10300, y: -560, x0: 9500, x1: 11100 },
    bells: [{ x: 11740, y: -940, r: 90, great: true }],
    checkpoints: [{ x: 1700, y: 0 }, { x: 4260, y: -130 }, { x: 5900, y: -690 }, { x: 8900, y: -690 }],
    signs: [
      { x: 250, y: -500, w: 700, h: 520, text: 'Ink: {inkJump} jump, {inkStrike} strike Chalk|Chalk: {chalkJump} jump, {chalkStrike} strike Ink' },
      { x: 960, y: -600, w: 560, h: 620, text: 'Jump with one, then strike it from below to send it up' },
      { x: 2440, y: -500, w: 460, h: 520, text: 'It hears you' },
      { x: 5720, y: -1200, w: 660, h: 520, text: '{freeze} stops time while you think' },
      { x: 11440, y: -1100, w: 660, h: 420, text: '{inkStrike} and {chalkStrike} together' },
    ],
    decor: [
      decor('shaft', 560, -760, 1.3), decor('water', 700, 0, 1, false, 620), decor('buckets', 930, 0, 1), decor('ropes', 300, -820, 1.2), decor('ropes', 1300, -1200, 1),
      decor('lostbell', 1330, -70, 1), decor('carving', 1180, -250, 1),
      decor('lamp', 1660, 0, 1), decor('rest', 1700, 0), decor('pit', 2600, 0, 1), decor('silt', 3380, 0, 1.2), decor('cart', 3220, 0, 1), decor('ropes', 2900, -610, 1), decor('pipes', 3650, -130, 1), decor('cage', 3900, -600, 1),
      decor('rest', 4260, -130), decor('silt', 4760, -130, 0.8, true), decor('forks', 4980, -350, 1), decor('statue', 5520, -350, 1.1), decor('carving', 5250, -480, 1), decor('shaft', 5300, -1400, 1),
      decor('rest', 5900, -690), decor('wheel', 6200, -760, 1.4), decor('ropes', 6330, -1400, 1.3), decor('lamp', 6620, -690, 1), decor('carving', 6860, -860, 1),
      decor('ropes', 7300, -1900, 1.6), decor('ropes', 8000, -1900, 1.8), decor('cage', 7700, -1500, 1.2), decor('shaft', 7900, -1900, 1.6), decor('water', 7850, 260, 1, false, 1400), decor('bones', 7450, 260, 1), decor('forks', 8380, 260, 1.4), decor('pipes', 8640, -690, 1.2),
      decor('wick', 9080, -690), decor('rest', 8900, -690), decor('lamp', 9200, -690, 1.1), decor('carving', 9360, -850, 1),
      decor('pump', 9900, -560, 1.2), decor('buckets', 10800, -560, 1.3), decor('shaft', 10300, -2500, 2.4), decor('ropes', 10000, -2500, 2), decor('ropes', 10650, -2500, 2), decor('water', 10300, -560, 1, false, 1500),
      decor('door', 11260, -690, 1), decor('lamp', 11420, -690, 1.1), decor('shaft', 11740, -2000, 1.6), decor('ropes', 11740, -1040, 1.2), decor('statue', 12040, -690, 1.3),
    ],
    tales: [
      { x: 250, y: -900, w: 900, h: 920, kind: 'place', lines: ['The Well'] },
      { x: 1060, y: -480, w: 300, h: 420, kind: 'carved', lines: ['They threw it down here in two halves.', 'We were told not to ask.'] },
      { x: 5130, y: -760, w: 300, h: 420, kind: 'carved', lines: ['It is so quiet now.', 'I cannot remember my shift.'] },
      { x: 6740, y: -1080, w: 300, h: 400, kind: 'carved', lines: ['Please. No sound.'] },
      { x: 8860, y: -960, w: 420, h: 280, kind: 'talk', who: 'Old Wick', lines: ['Was that you? That knocking?', 'I had forgotten what it was like. Hearing.', 'He still draws water, up ahead. Nobody told him to stop.'] },
      { x: 9240, y: -960, w: 220, h: 280, kind: 'carved', lines: ['One foot on each wall. Never look down.'] },
      { x: 11220, y: -1040, w: 400, h: 360, kind: 'carved', lines: ['Rung at dawn for the living.', 'Rung once for each of the dead.'] },
    ],
  }
}
