// Bakes the drawings of the Well into textures, once, at load. What is far away is drawn small and out
// of focus here, so that a frame only has to place finished pictures.

import type { DecorKind } from '../../sim/types.ts'
import type { Sprite } from '../api.ts'
import { Atlas, arcPts, blobPts, contextOf, curve, flat, makeCanvas, rng, type Ctx, type Rand } from '../brush.ts'
import { arch, bell, bellPts, chain, coil, column, fern, fork, ground, hanging, pipes, rope, solid, stair, stroke, wheel, type Tone } from './motifs.ts'

const TAU = Math.PI * 2

// Vesper means evening. The light down here is the last light of a day that never ended: gold where it is
// strongest, then rose, then plum, then a black that is still warm. Far things are close to the colour of
// the haze; only the layer one plays on has light edges, and those are bronze.
export const MASS = 0x0a060d
const FAR: Tone = { hi: 0xd98a63, mid: 0xc4745a, lo: 0xa85a55, line: 0x964e52, rim: 0xf4b585, w: 4, etch: 0 }
const MID: Tone = { hi: 0x97484f, mid: 0x7a364a, lo: 0x5e2842, line: 0x441c37, rim: 0xd97f5d, w: 5, etch: 0.35 }
const NEAR: Tone = { hi: 0x54243f, mid: 0x3a1833, lo: 0x260f26, line: 0x140816, rim: 0xb65f4c, w: 5, etch: 0.8 }
export const PLAY: Tone = { hi: 0xa9724e, mid: 0x5f3a3a, lo: 0x271526, line: 0x0b060e, rim: 0xffd99a, w: 4.4, etch: 1 }
const BLACK: Tone = { hi: 0x0c0710, mid: 0x0a060e, lo: 0x08040b, line: 0x07040a, rim: 0x1d1020, w: 5, etch: 0 }

export interface DeepArt {
  top: Sprite[]; wall: Sprite[]; hang: Sprite[]; ledge: Sprite[]
  far: Sprite[]; mid: Sprite[]; near: Sprite[]; low: Sprite[]; over: Sprite[]
  mist: Sprite[]; pool: Sprite; beam: Sprite; mote: Sprite; edge: Sprite; flame: Sprite
  decor: Record<DecorKind, Sprite>
  figures: Sprite[]
  bell: Sprite; tongue: Sprite; gate: Sprite; crate: Sprite; crank: Sprite
}

export function drawDeep(a: Atlas): DeepArt {
  const r = rng(1711)
  /** Drawn at a low resolution and blurred: `blur` is in world units. */
  const soft = (w: number, h: number, scale: number, blur: number, draw: (c: Ctx, r: Rand) => void, ax = 0.5, ay = 1): Sprite =>
    a.add(w, h, scale, (c) => {
      const pad = Math.ceil(blur * 2), t = makeCanvas(Math.ceil((w + pad * 2) * scale), Math.ceil((h + pad * 2) * scale)), q = contextOf(t)
      q.scale(scale, scale); q.translate(pad + w * ax, pad + h * ay)
      draw(q, r)
      c.filter = blur > 0 ? `blur(${(blur * scale).toFixed(2)}px)` : 'none'
      c.drawImage(t as CanvasImageSource, -w * ax - pad, -h * ay - pad, w + pad * 2, h + pad * 2)
      c.filter = 'none'
    }, ax, ay)
  const crisp = (w: number, h: number, draw: (c: Ctx, r: Rand) => void, ax = 0.5, ay = 1, scale = 1.35): Sprite => a.add(w, h, scale, (c) => draw(c, r), ax, ay)
  /** Fades the lower part of a drawing out, where it would stand in the mist. */
  const fade = (c: Ctx, w: number, from: number, to: number): void => {
    const g = c.createLinearGradient(0, from, 0, to); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)')
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = g; c.fillRect(-w, from, w * 2, Math.abs(to - from) + 60); c.globalCompositeOperation = 'source-over'
  }
  /** The same at the top, for what hangs from somewhere above the picture. */
  const lose = (c: Ctx, w: number, to: number): void => {
    const g = c.createLinearGradient(0, 0, 0, to); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.25, 'rgba(0,0,0,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = g; c.fillRect(-w, -60, w * 2, to + 60); c.globalCompositeOperation = 'source-over'
  }
  const beam = (c: Ctx, x0: number, x1: number, y: number, t: Tone): void => solid(c, curve([x0, y, (x0 + x1) / 2, y + 7, x1, y, x1, y + 26, (x0 + x1) / 2, y + 34, x0, y + 25], true, 8), t, r)

  const far: Sprite[] = [
    soft(900, 760, 0.34, 7, (c) => { for (const [x, w, h] of [[-300, 190, 330], [0, 230, 420], [310, 180, 300]] as const) arch(c, x, 0, w, h, 34, FAR, r); fade(c, 500, -220, 0) }),
    soft(560, 1100, 0.34, 7, (c) => { column(c, 0, 0, 230, 760, FAR, r); arch(c, 0, -700, 150, 190, 34, FAR, r); bell(c, 0, -735, 84, 104, FAR, r); for (const s of [-1, 1]) column(c, s * 190, 0, 70, 430, FAR, r); fade(c, 400, -300, 0) }),
    soft(760, 760, 0.34, 7, (c) => { wheel(c, 0, -400, 320, FAR, r, 10); column(c, -30, 0, 90, 330, FAR, r); fade(c, 500, -230, 0) }),
    soft(900, 640, 0.34, 7, (c) => { stair(c, -400, 0, 11, 66, 46, FAR, r); arch(c, 240, 0, 170, 330, 30, FAR, r); fade(c, 520, -200, 0) }),
    soft(620, 980, 0.34, 7, (c) => { pipes(c, 0, 0, 500, 900, FAR, r, 9); fade(c, 400, -260, 0) }),
  ]
  const mid: Sprite[] = [
    soft(760, 900, 0.46, 4, (c) => { arch(c, 0, 0, 380, 600, 66, MID, r); for (const x of [-110, 100]) chain(c, x, -500, 300, 17, MID, r); bell(c, -110, -90, 120, 150, MID, r); fade(c, 480, -240, 0) }),
    soft(300, 1150, 0.46, 4, (c) => { column(c, 0, 0, 170, 1080, MID, r); fade(c, 200, -300, 0) }),
    soft(720, 720, 0.46, 4, (c) => { wheel(c, 0, -360, 300, MID, r, 8, 1); rope(c, [292, -360, 300, -120, 288, 0], 22, MID, r); fade(c, 420, -150, 0) }),
    soft(640, 640, 0.46, 4, (c) => { stair(c, 300, 0, 8, 72, 58, MID, r, -1); for (let i = 0; i < 4; i++) { const x = -250 + i * 145, y = -58 * (7 - i * 2); stroke(c, [x, y, x, y - 90], 9, MID.line, r, 1, 0) } fade(c, 400, -160, 0) }),
    soft(520, 820, 0.46, 4, (c) => { pipes(c, 0, 0, 400, 720, MID, r, 6); fade(c, 320, -220, 0) }),
    // From above: a cluster of lost bells on their ropes.
    soft(560, 900, 0.46, 4, (c) => { for (const [x, l, w] of [[-170, 520, 110], [-20, 700, 150], [150, 400, 90], [220, 610, 80]] as const) { rope(c, [x, 0, x + 6, l * 0.5, x, l - w * 1.3], 13, MID, r); bell(c, x, l, w, w * 1.25, MID, r) } lose(c, 300, 240) }, 0.5, 0),
  ]
  const near: Sprite[] = [
    soft(620, 860, 0.62, 1.8, (c) => { arch(c, 0, 0, 330, 560, 70, NEAR, r); rope(c, [-60, -480, -52, -330, -62, -190], 15, NEAR, r); solid(c, blobPts(-62, -170, 24, 30, 0.05, r), NEAR, r); fade(c, 400, -130, 0) }),
    soft(230, 1000, 0.62, 1.8, (c) => { column(c, 0, 0, 130, 960, NEAR, r); fade(c, 160, -160, 0) }),
    soft(560, 560, 0.62, 1.8, (c) => { wheel(c, 0, -250, 240, NEAR, r, 8, 2); fern(c, -200, 0, 90, NEAR, r); fern(c, 190, 0, 70, NEAR, r); fade(c, 320, -110, 0) }),
    soft(520, 420, 0.62, 1.8, (c) => { for (let i = 0; i < 6; i++) { const x = -220 + i * 88; stroke(c, [x, 0, x, -190], 12, NEAR.line, r, 1, 0); fork(c, x, -150, 120, NEAR, r) } stroke(c, curve([-240, -120, 0, -96, 240, -122]), 13, NEAR.line, r, 1, 0); stroke(c, curve([-240, -40, 0, -52, 240, -42]), 13, NEAR.line, r, 1, 0); fade(c, 320, -70, 0) }),
    soft(420, 980, 0.62, 1.8, (c) => { rope(c, [-120, 0, -110, 300, -126, 640], 20, NEAR, r); chain(c, 30, 0, 780, 22, NEAR, r); bell(c, -126, 780, 120, 150, NEAR, r); rope(c, [140, 0, 150, 240, 138, 470], 15, NEAR, r); lose(c, 240, 230) }, 0.5, 0),
  ]
  // The black frame in front: soft enough to be seen past.
  const low: Sprite[] = [
    soft(760, 330, 0.3, 9, (c) => { solid(c, curve([-370, 40, -330, -90, -240, -60, -160, -170, -40, -110, 60, -190, 170, -90, 280, -130, 370, 40], true, 8), BLACK, r); for (const x of [-250, -60, 90, 260]) fern(c, x, -80, 150, BLACK, r) }),
    soft(700, 420, 0.3, 9, (c) => { wheel(c, 90, -120, 240, BLACK, r, 8, 2); for (const x of [-280, -190]) fern(c, x, 0, 170, BLACK, r) }),
    soft(620, 380, 0.3, 9, (c) => { for (const x of [-220, -80, 70, 200]) { stroke(c, curve([x, 40, x + 8, -120, x + (r() - 0.5) * 50, -230 - r() * 90]), 24, BLACK.line, r, 1, [0, 0.4]) } stroke(c, curve([-280, -90, 0, -130, 280, -70]), 26, BLACK.line, r, 1, 0) }),
  ]
  const over: Sprite[] = [
    soft(820, 460, 0.3, 9, (c) => { solid(c, curve([-410, -60, -380, 60, -270, 40, -200, 130, -90, 70, 30, 90, 120, 40, 260, 110, 380, 30, 410, -60], true, 8), BLACK, r); hanging(c, 760, BLACK, r, 1.9); lose(c, 430, 70) }, 0.5, 0),
    soft(420, 900, 0.3, 9, (c) => { chain(c, -60, 0, 760, 34, BLACK, r); rope(c, [90, 0, 104, 260, 84, 560], 28, BLACK, r); bell(c, 84, 760, 170, 210, BLACK, r); lose(c, 240, 260) }, 0.5, 0),
    soft(520, 700, 0.3, 9, (c) => { for (let i = 0; i < 6; i++) rope(c, [-220 + i * 88, 0, -210 + i * 80, 180, -230 + i * 92, 300 + r() * 340], 18 + r() * 10, BLACK, r); lose(c, 300, 200) }, 0.5, 0),
  ]

  const cloud = (seed: number): Sprite => {
    const q = rng(seed)
    return a.add(640, 260, 0.4, (c) => {
      c.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 26; i++) {
        const x = (q() - 0.5) * 400, y = (q() - 0.5) * 90, R = 50 + q() * 90, g = c.createRadialGradient(x, y, 0, x, y, R)
        g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2)
      }
      c.globalCompositeOperation = 'source-over'
    }, 0.5, 0.5)
  }
  const glow = (w: number, h: number, scale: number, stops: [number, number][]): Sprite => a.add(w, h, scale, (c) => {
    const n = Math.ceil(w * scale), m = Math.ceil(h * scale), t = makeCanvas(n, m), q = contextOf(t), im = q.createImageData(n, m)
    for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
      const d = Math.min(1, Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / m - 0.5) * 2)
      let v = 0
      for (let k = 1; k < stops.length; k++) if (d <= stops[k]![0]) { const [d0, v0] = stops[k - 1]!, [d1, v1] = stops[k]!; v = v0 + (v1 - v0) * ((d - d0) / (d1 - d0)); break }
      const i = (y * n + x) * 4
      im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.max(0, v * 255 + (v > 0.004 ? (r() - 0.5) * 3 : 0))
    }
    q.putImageData(im, 0, 0)
    c.drawImage(t as CanvasImageSource, -w / 2, -h / 2, w, h)
  }, 0.5, 0.5)

  // --- things that stand where one plays ------------------------------------------------------
  const T = PLAY
  const bench = (c: Ctx): void => {
    // A seat hung from two forks, with a small bell to sit under.
    for (const x of [-78, 78]) { stroke(c, [x, 0, x * 0.97, -84], 9 + T.w, T.line, r, 1, 0); stroke(c, [x, 0, x * 0.97, -84], 8, T.mid, r, 1, 0); fork(c, x * 0.97, -78, 66, T, r) }
    rope(c, [-74, -92, 0, -74, 74, -92], 6, T, r)
    bell(c, 0, -46, 30, 34, T, r)
    solid(c, curve([-92, -30, 0, -25, 92, -30, 94, -17, 0, -11, -94, -17], true, 4), T, r)
  }
  const plate = (c: Ctx): void => {
    solid(c, curve([-120, -8, -112, -122, -60, -146, 0, -152, 62, -145, 114, -120, 120, -8], true, 5), { ...T, hi: T.mid, mid: T.lo, rim: 0xe0a873 }, r)
    for (let k = 0; k < 4; k++) for (let x = -84 + (k % 2) * 8; x < 76; ) { const w = 7 + r() * 17, y = -112 + k * 24; stroke(c, curve([x, y, x + w * 0.35, y - 9 * (r() - 0.3), x + w * 0.7, y + 6 * r(), x + w, y - 4 * r()]), 2.3, T.rim, r, 0.75, 0.3); x += w + 7 }
  }
  /** Somebody who could not bear it, holding both ears. The robe has the shape every robe had here. */
  const statue = (c: Ctx): void => {
    solid(c, [-66, 0, -60, -30, 60, -30, 66, 0], T, r)
    solid(c, bellPts(0, -30, 116, 150), T, r)
    for (const x of [-24, 2, 26]) stroke(c, curve([x * 0.4, -168, x * 0.7, -110, x * 1.2, -40]), 2.6, T.line, r, 0.8, 0.3)
    solid(c, blobPts(0, -196, 26, 31, 0.02, r), T, r)
    // Bowed head, eyes shut.
    for (const e of [-1, 1]) stroke(c, arcPts(e * 9 + 1, -196, 5.5, 4, 0.3, Math.PI - 0.3), 2.6, T.line, r, 1, 0.2)
    for (const e of [-1, 1]) {
      const p = curve([e * 25, -150, e * 55, -138, e * 60, -158, e * 31, -196], false, 3)
      stroke(c, p, 17 + T.w, T.line, r, 1, 0); stroke(c, p, 16, T.mid, r, 1, 0); stroke(c, p.map((v) => v - 3), 3, T.rim, r, 0.6, 0.3)
      solid(c, blobPts(e * 28, -199, 9, 12, 0.03, r, e * 0.3), T, r)
    }
  }

  const decor: Record<DecorKind, Sprite> = {
    wheel: crisp(330, 330, (c) => wheel(c, 0, 0, 150, T, r, 8), 0.5, 0.5),
    buckets: crisp(200, 130, (c) => {
      const tub = (x: number, y: number, w: number, h: number, tilt: number): void => { c.save(); c.translate(x, y); c.rotate(tilt); solid(c, curve([-w * 0.42, 0, -w / 2, -h, w / 2, -h, w * 0.42, 0], true, 5), T, r); for (const v of [0.25, 0.75]) stroke(c, curve([-w * 0.45, -h * v, 0, -h * v + 4, w * 0.45, -h * v]), 4, T.line, r, 1, 0); flat(c, arcPts(0, -h, w * 0.47, 6, 0, TAU), T.line); c.restore() }
      tub(-50, 0, 62, 58, 0.02); tub(24, 0, 56, 52, -0.04); tub(-14, -54, 54, 50, 0.1); tub(74, -10, 50, 46, 1.3)
    }),
    pump: crisp(230, 290, (c) => { solid(c, [-46, 0, -38, -168, 38, -168, 46, 0], T, r); solid(c, curve([-52, -166, 0, -196, 52, -166, 50, -148, 0, -158, -50, -148], true, 4), T, r); const h = curve([10, -186, 60, -238, 100, -196, 108, -120]); stroke(c, h, 13 + T.w, T.line, r, 1, 0); stroke(c, h, 12, T.mid, r, 1, 0); const s = curve([-40, -110, -80, -112, -92, -84]); stroke(c, s, 20 + T.w, T.line, r, 1, 0); stroke(c, s, 19, T.lo, r, 1, 0); for (const y of [-40, -90]) stroke(c, [-43, y, 43, y], 5, T.line, r, 1, 0); coil(c, 0, -66, 17, T, r) }),
    ropes: crisp(150, 620, (c) => { rope(c, [-40, 0, -34, 200, -46, 430], 13, NEAR, r); rope(c, [20, 0, 28, 260, 14, 560], 10, NEAR, r); chain(c, 56, 0, 330, 15, NEAR, r); coil(c, -46, 452, 24, NEAR, r); lose(c, 90, 190) }, 0.5, 0, 0.9),
    lostbell: crisp(250, 200, (c) => { c.save(); c.rotate(0.32); bell(c, 0, 6, 180, 170, T, r); c.restore(); for (const x of [-92, 84]) { const s = 10 + r() * 6; solid(c, blobPts(x, -s * 0.4, s * 1.5, s, 0.1, r), T, r) } fern(c, 100, 0, 34, T, r) }),
    lamp: crisp(110, 260, (c) => { const p = curve([0, 0, 2, -120, -4, -196, 16, -226, 34, -214]); stroke(c, p, 8 + T.w, T.line, r, 1, 0); stroke(c, p, 7, T.mid, r, 1, 0); solid(c, [-17, 0, -10, -12, 10, -12, 17, 0], T, r); stroke(c, [34, -214, 34, -200], 3, T.line, r, 1, 0); solid(c, bellPts(34, -160, 40, 44), T, r); flat(c, arcPts(34, -158, 15, 5, 0, TAU), 0x3a2130) }),
    rest: crisp(230, 150, bench),
    carving: crisp(260, 165, plate),
    shaft: a.add(10, 10, 1, () => {}),
    forks: crisp(210, 290, (c) => { for (const [x, h] of [[-62, 176], [-14, 262], [32, 214], [70, 150]] as const) fork(c, x, -12, h, T, r); solid(c, curve([-98, 0, -90, -20, 0, -25, 90, -20, 98, 0], true, 4), T, r) }),
    cart: crisp(270, 180, (c) => { const p = curve([-104, -58, -110, -112, 100, -112, 92, -58], true, 5); solid(c, p, T, r); for (const x of [-60, -16, 28, 68]) stroke(c, [x, -60, x + 1, -110], 3, T.line, r, 0.9, 0); solid(c, curve([-92, -108, -50, -146, 10, -132, 60, -150, 88, -108], true, 5), { ...T, hi: T.mid }, r); wheel(c, -40, -42, 41, T, r, 6); const h = curve([98, -84, 126, -92, 128, -30]); stroke(c, h, 9, T.line, r, 1, 0) }),
    silt: crisp(300, 130, (c) => { solid(c, curve([-142, 4, -96, -34, -48, -88, 2, -104, 46, -74, 100, -30, 144, 4], true, 5), { ...T, hi: 0x7c5145 }, r); for (let i = 0; i < 16; i++) { const x = (r() - 0.5) * 190, y = -8 - r() * (70 - Math.abs(x) * 0.6); stroke(c, [x, y, x + 5 + r() * 6, y + 1], 2.2, T.line, r, 0.6, 0.4) } const s = [34, -80, 62, -152] as number[]; stroke(c, s, 7, T.line, r, 1, 0); solid(c, blobPts(30, -66, 12, 17, 0.05, r), T, r) }),
    pit: crisp(220, 70, (c) => { for (const s of [-1, 1]) { stroke(c, [s * 80, 0, s * 78, -54], 9, T.line, r, 1, 0); solid(c, blobPts(s * 78, -56, 9, 9, 0.05, r), T, r) } rope(c, [-78, -44, 0, -24, 78, -44], 5, T, r) }),
    statue: crisp(170, 270, statue),
    pipes: crisp(260, 380, (c) => pipes(c, 0, 0, 210, 330, { ...T, hi: T.mid, rim: 0xe6ab74 }, r, 5)),
    cage: crisp(150, 330, (c) => { chain(c, 0, 0, 150, 13, NEAR, r); const p = bellPts(0, 300, 110, 140); for (const u of [-0.42, -0.2, 0.02, 0.24, 0.45]) stroke(c, curve([u * 40, 168, u * 74, 220, u * 104, 298]), 6, NEAR.line, r, 1, 0); stroke(c, p, 7, NEAR.line, r, 1, 0); stroke(c, [-56, 300, 56, 300], 10, NEAR.line, r, 1, 0) }, 0.5, 0, 1),
    wick: a.add(10, 10, 1, () => {}),
    bones: crisp(260, 90, (c) => { for (let i = 0; i < 6; i++) { const x = -96 + i * 36, h = 30 + Math.sin(i * 0.9) * 26, p = curve([x, 4, x - 9, -h * 0.7, x + 15, -h]); stroke(c, p, 9, T.line, r, 1, [0, 0.5]); stroke(c, p, 4.5, 0xd9b394, r, 1, [0, 0.5]) } solid(c, blobPts(106, -16, 24, 19, 0.06, r), { ...T, hi: 0xd9b394, mid: 0x94695a }, r); for (const x of [100, 114]) flat(c, blobPts(x, -15, 5, 6, 0.05, r), T.line) }),
    door: crisp(380, 480, (c) => arch(c, 0, 0, 190, 330, 52, T, r, () => { const g = c.createLinearGradient(0, -330, 0, 0); g.addColorStop(0, 'rgba(255,170,110,.25)'); g.addColorStop(1, 'rgba(255,214,150,.65)'); c.fillStyle = g; c.fillRect(-150, -340, 300, 345) })),
    water: a.add(700, 40, 0.8, (c) => {
      const g = c.createLinearGradient(-350, 0, 350, 0); g.addColorStop(0, 'rgba(255,205,150,0)'); g.addColorStop(0.2, 'rgba(255,205,150,.5)'); g.addColorStop(0.8, 'rgba(255,205,150,.5)'); g.addColorStop(1, 'rgba(255,205,150,0)')
      c.fillStyle = g; c.fillRect(-350, -2, 700, 3.4)
      for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 560, y = 3 + r() * 24; c.globalAlpha = 0.34 * (1 - y / 30); c.fillRect(x, y, 30 + r() * 90, 1.8) }
      c.globalAlpha = 1
    }, 0.5, 0.15),
  }

  const tops: Sprite[] = [], walls: Sprite[] = [], hangs: Sprite[] = [], ledges: Sprite[] = []
  for (let i = 0; i < 7; i++) tops.push(a.add(332, 168, 1.3, (c) => ground(c, 332, 124, T, MASS, r, i), 0.5, 44 / 168))
  for (let i = 0; i < 4; i++) walls.push(a.add(332, 120, 1.1, (c) => ground(c, 332, 104, { ...T, hi: 0x6d4340, mid: 0x3c2230, rim: 0xb9785a }, MASS, r, 7), 0.5, 16 / 120))
  for (let i = 0; i < 4; i++) hangs.push(a.add(332, 220, 1, (c) => hanging(c, 320, { ...T, line: MASS, rim: 0xa5644c }, r), 0.5, 12 / 220))
  for (let i = 0; i < 3; i++) ledges.push(a.add(300, 96, 1.35, (c) => {
    for (const x of [-104, 96]) { const p = curve([x, 26, x + 5, 48, x - 3, 70 + r() * 16]); rope(c, p, 6, T, r) }
    solid(c, curve([-147, 1, -60, -0.5, 40, 0.8, 147, 0.5, 146, 25, 40, 29, -70, 27, -146, 24], true, 5), T, r)
    for (const x of [-92, -20, 58, 110]) stroke(c, [x + r() * 10, 3, x + r() * 10, 25], 2.6, T.line, r, 0.9, 0)
    stroke(c, curve([-140, 1.6, 0, 0.6, 140, 1.6]), 3, T.rim, r, 0.95, 0.2)
    for (const x of [-120, 118]) { solid(c, blobPts(x, 13, 7, 7, 0.05, r), T, r) }
  }, 0.5, 10 / 96))
  const crank = crisp(120, 40, (c) => { stroke(c, [-46, 0, 46, 0], 13 + T.w, T.line, r, 1, 0); stroke(c, [-46, 0, 46, 0], 12, T.mid, r, 1, 0); solid(c, blobPts(46, 0, 13, 16, 0.04, r), T, r) }, 0.12, 0.5)

  return {
    top: tops, wall: walls, hang: hangs, ledge: ledges, far, mid, near, low, over,
    mist: [cloud(5), cloud(6), cloud(7)],
    pool: glow(400, 400, 0.4, [[0, 0.9], [0.25, 0.62], [0.55, 0.24], [0.8, 0.06], [1, 0]]),
    beam: a.add(260, 900, 0.3, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(0.6, 'rgba(255,255,255,.24)'); g.addColorStop(1, 'rgba(255,255,255,0)')
      c.filter = 'blur(5px)'; c.fillStyle = g
      c.beginPath(); c.moveTo(-34, 0); c.lineTo(40, 0); c.lineTo(112, 900); c.lineTo(-100, 900); c.fill()
      c.globalAlpha = 0.5; c.beginPath(); c.moveTo(-12, 0); c.lineTo(10, 0); c.lineTo(40, 900); c.lineTo(-20, 900); c.fill(); c.globalAlpha = 1; c.filter = 'none'
    }, 0.5, 0),
    mote: glow(16, 16, 2, [[0, 1], [0.35, 0.8], [1, 0]]),
    flame: glow(60, 60, 1.6, [[0, 1], [0.16, 0.95], [0.3, 0.42], [1, 0]]),
    edge: a.add(320, 180, 0.8, (c) => {
      const n = 256, m = 144, t = makeCanvas(n, m), q = contextOf(t), im = q.createImageData(n, m)
      for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
        const u = Math.abs((x + 0.5) / n - 0.5) * 2, v = Math.abs((y + 0.5) / m - 0.47) * 2, d = Math.pow(u ** 2.6 + v ** 2.6, 1 / 2.6)
        const k = Math.max(0, Math.min(1, (d - 0.52) / 0.62)), i = (y * n + x) * 4
        im.data[i] = 9; im.data[i + 1] = 4; im.data[i + 2] = 11; im.data[i + 3] = Math.max(0, Math.min(255, k * k * (3 - 2 * k) * 238 + (r() - 0.5) * 5))
      }
      q.putImageData(im, 0, 0); c.drawImage(t as CanvasImageSource, -160, -90, 320, 180)
    }, 0.5, 0.5),
    decor, crank, figures: FIGURES.map(([n, m, k]) => a.add(200, 200, 1.5, (c) => figure(c, n, m, k), 0.5, 0.5)),
    bell: crisp(250, 280, (c) => bell(c, 0, 240, 220, 226, { ...T, hi: 0xd9a05e, mid: 0x7d4a3e }, r), 0.5, 0.02),
    tongue: crisp(50, 170, (c) => { stroke(c, [0, 0, 0, 120], 10, T.line, r, 1, 0); solid(c, blobPts(0, 134, 20, 24, 0.03, r), T, r) }, 0.5, 0.02),
    gate: crisp(110, 420, (c) => { for (const x of [-34, 0, 34]) { rope(c, [x, 0, x + 2, 200, x, 404], 12, T, r); solid(c, [x - 9, 396, x, 419, x + 9, 396], T, r) } for (const y of [40, 150, 260, 366]) beam(c, -50, 50, y, T) }, 0.5, 0, 1.1),
    crate: crisp(90, 90, (c) => { solid(c, [-39, -80, 39, -80, 41, 0, -41, 0], T, r); for (const y of [-54, -27]) stroke(c, [-39, y, 39, y], 3.4, T.line, r, 1, 0); rope(c, [-40, -70, 38, -10], 6, T, r) }),
  }
}

/** Chladni's figures: where a round plate that sings with n and m waves stands still, the sand gathers. */
const FIGURES = [[2, 3, 1], [3, 5, -1], [4, 7, 1], [5, 6, -1]] as const
function figure(c: Ctx, n: number, m: number, sign: number): void {
  const N = 300, t = makeCanvas(N, N), q = contextOf(t), im = q.createImageData(N, N), P = Math.PI
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, d = Math.hypot(u, v), i = (y * N + x) * 4
    if (d > 1) continue
    const f = Math.cos(n * P * u * 0.72) * Math.cos(m * P * v * 0.72) + sign * Math.cos(m * P * u * 0.72) * Math.cos(n * P * v * 0.72)
    const line = Math.exp(-((f / (0.012 * (n + m) + 0.02)) ** 2)), edge = Math.min(1, (1 - d) * 7)
    im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255 * Math.min(1, line * 1.05) * edge
  }
  q.putImageData(im, 0, 0); c.drawImage(t as CanvasImageSource, -100, -100, 200, 200)
}
