// The people of the Well, drawn so that their mood can be read from across the room. Under hoods shaped like
// bells there are only eyes: cold while they are lost in the silence, warm for a moment when they remember.
// Their limbs are not animations but follow from what they do: feet stay where they are planted until the
// body has gone too far, hands go to whatever they are busy with, everything soft swings behind.

import type { Enemy, World } from '../../sim/types.ts'
import type { Sprite, View } from '../api.ts'
import { Atlas, arcPts, blobPts, curve, flat, inside, rng, type Ctx } from '../brush.ts'
import { clamp, clamp01, ease, lerp, smooth } from '../look.ts'
import type { FullPainter } from '../painter.ts'
import { bellPts, solid, stroke, type Tone } from './motifs.ts'

const LINE = 0x0b060e, SKIN = 0x7b5350, SKIN_FAR = 0x4b3036, COLD = 0x8df2e2, HOT = 0x62f0dc, WARM = 0xffd487, TAU = Math.PI * 2
const COAT: Tone = { hi: 0xa87558, mid: 0x6a4144, lo: 0x33203a, line: LINE, rim: 0xffd7a0, w: 4.4, etch: 1 }
const METAL: Tone = { hi: 0xc99a66, mid: 0x7a5144, lo: 0x382230, line: LINE, rim: 0xffe2ae, w: 4, etch: 0.8 }
const FUR: Tone = { hi: 0xc9a08c, mid: 0x86595c, lo: 0x47293d, line: LINE, rim: 0xffe0b8, w: 3.6, etch: 0.9 }

interface Art { coat: Sprite; apron: Sprite; bucket: Sprite; silt: Sprite; cog: Sprite; ear: Sprite; wing: Sprite; fur: Sprite; hand: Sprite; foot: Sprite }

/** A value that swings to where it should be, for hoods, ears and buckets. */
class Swing {
  x = 0; v = 0
  step(goal: number, k: number, damp: number, dt: number): number { const n = Math.max(1, Math.ceil(dt * 200)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * k * k - this.v * 2 * damp * k) * h; this.x += this.v * h } return this.x }
}

class Actor {
  seen = 0
  lean = new Swing(); hood = new Swing(); load = new Swing(); earL = new Swing(); earR = new Swing()
  feet = [0, 0, 0, 0]; from = [0, 0, 0, 0]; go = [1, 1] // where each foot stands, where it came from, how far its step is
  hx = [0, 0]; hy = [0, 0] // hands
  lookX = 0; lookY = 0; blink = 0; next = 2; bob = 0; wide = 0; warm = 0; new = true; lastV = 0; flap = 0; t = 0
}

export class FolkArt {
  private readonly art: Art
  private readonly actors = new Map<number, Actor>()
  private world: World | null = null
  private frame = 0

  constructor(p: FullPainter) {
    const at = new Atlas(1024), r = rng(61), add = (w: number, h: number, d: (c: Ctx) => void, ax = 0.5, ay = 0.5): Sprite => at.add(w, h, 2, d, ax, ay)
    const hole = (c: Ctx, x: number, y: number, rx: number, ry: number): void => { flat(c, blobPts(x, y, rx + 3, ry + 3, 0.02, r), LINE); flat(c, blobPts(x, y, rx, ry, 0.02, r), 0x120a16) }
    this.art = {
      // The anchor is where the hips are, under the rim.
      coat: add(92, 100, (c) => {
        solid(c, bellPts(0, 14, 70, 78), COAT, r)
        inside(c, bellPts(0, 14, 70, 78), () => { for (const y of [4, 8]) stroke(c, curve([-38, y + 1, 0, y + 4, 38, y + 1]), 2, LINE, r, 0.8, 0); for (const [x, y] of [[-14, -44], [-20, -26], [16, -10]] as const) { stroke(c, [x - 5, y, x + 5, y + 2], 1.8, 0xffd7a0, r, 0.6, 0.2) } })
        hole(c, 6, -30, 13.5, 12)
        // A loop on top, where a rope once went through.
        stroke(c, arcPts(0, -68, 5, 6, Math.PI, TAU), 4, LINE, r, 1, 0)
      }, 0.5, 0.8),
      apron: add(108, 108, (c) => {
        solid(c, bellPts(0, 14, 88, 74), COAT, r)
        solid(c, curve([-20, -18, 20, -18, 25, 12, 0, 16, -25, 12], true, 4), { ...METAL, hi: 0x8d6050, mid: 0x553640 }, r)
        for (const x of [-15, 0, 15]) flat(c, blobPts(x, -12, 2.2, 2.2, 0, r), 0xffd7a0)
        hole(c, 6, -34, 14, 11)
        for (const s of [-1, 1]) stroke(c, arcPts(s * 9, -62, 8, 7, Math.PI, TAU), 4, LINE, r, 1, 0)
      }, 0.5, 0.8),
      bucket: add(64, 62, (c) => { solid(c, curve([-18, 20, -23, -18, 23, -18, 18, 20], true, 4), METAL, r); for (const y of [-8, 10]) stroke(c, curve([-21, y, 0, y + 3, 21, y]), 3.4, LINE, r, 1, 0); stroke(c, arcPts(0, -18, 20, 13, Math.PI, TAU), 3.2, LINE, r, 1, 0); flat(c, arcPts(0, -18, 21, 4.4, 0, TAU), LINE) }),
      silt: add(48, 24, (c) => solid(c, curve([-20, 5, -12, -5, 0, -9, 12, -5, 20, 5], true, 3), { ...COAT, hi: 0xd2a27c, mid: 0x8c5f55, w: 2.6 }, r, { rim: 0.8 })),
      cog: add(52, 52, (c) => { const q: number[] = []; for (let i = 0; i < 9; i++) for (const [a, k] of [[-0.24, 14], [-0.15, 21], [0.15, 21], [0.24, 14]] as const) { const t = (i / 9) * TAU + a; q.push(Math.cos(t) * k, Math.sin(t) * k) } solid(c, q, METAL, r); flat(c, blobPts(0, 0, 5.5, 5.5, 0, r), LINE) }),
      // Anchored at the root.
      ear: add(48, 96, (c) => { solid(c, curve([0, 2, -17, -26, -15, -62, 0, -88, 15, -62, 16, -26], true, 4), FUR, r); inside(c, curve([0, -6, -9, -30, -8, -58, 0, -76, 8, -58, 9, -30], true, 4), () => { flat(c, [-20, 0, 20, 0, 20, -90, -20, -90], 0x47293d); for (let i = 0; i < 7; i++) stroke(c, curve([-9, -14 - i * 9, 0, -19 - i * 9, 9, -14 - i * 9]), 1.6, 0xd9a58c, r, 0.55, 0.3) }) }, 0.5, 0.96),
      wing: add(112, 82, (c) => { solid(c, curve([0, 0, 22, -30, 62, -36, 98, -14, 84, 6, 90, 24, 62, 20, 54, 34, 30, 20], true, 4), { ...FUR, hi: 0xb9816c, mid: 0x6c4352 }, r); for (const e of [[92, -12], [84, 22], [54, 32]] as const) stroke(c, curve([3, 1, e[0] * 0.5, e[1] * 0.4 - 6, e[0], e[1]]), 2, LINE, r, 0.8, [0, 0.5]) }, 0.05, 0.52),
      fur: add(56, 66, (c) => { const q: number[] = []; for (let i = 0; i < 44; i++) { const t = (i / 44) * TAU, k = i % 2 ? 1 : 1.13; q.push(Math.cos(t) * 19 * k, Math.sin(t) * 24 * k) } solid(c, q, FUR, r); hole(c, 0, -8, 13, 9.5) }),
      hand: add(20, 20, (c) => solid(c, blobPts(0, 0, 6, 6.6, 0.05, r), { ...COAT, hi: 0xc08d74, w: 3 }, r, { rim: 0.5 })),
      foot: add(36, 18, (c) => solid(c, curve([-9, 3, -9, -4, 0, -6, 12, -2, 14, 3], true, 3), { ...COAT, hi: 0x8a5c50, w: 3 }, r, { rim: 0.5 }), 0.4, 0.65),
    }
    at.finish(p)
  }

  update(w: World, dt: number): void {
    if (w !== this.world) { this.world = w; this.actors.clear() }
    this.frame++
    for (const e of w.enemies) {
      if (!e.folk) continue
      let a = this.actors.get(e.id)
      if (!a) this.actors.set(e.id, a = new Actor())
      a.seen = this.frame
      this.move(w, e, a, w.freeze > 0 ? dt * 0.1 : w.held.on ? 0 : dt)
    }
    for (const [id, a] of this.actors) if (a.seen !== this.frame) this.actors.delete(id)
  }

  /** The body between the few things the simulation decides. */
  private move(w: World, e: Enemy, a: Actor, dt: number): void {
    const f = e.folk!, s = e.face, m = f.mood, k = clamp01(f.t / f.dur), floor = e.y + e.r
    a.t += dt
    if (a.new) { a.new = false; a.feet = [e.x - 9, floor, e.x + 9, floor]; a.hx = [e.x, e.x]; a.hy = [e.y, e.y]; a.next = 1 + Math.random() * 3 }
    const full = f.load.on ? f.fill : 0
    const lean = m === 'work' ? 0.1 + 0.16 * full : m === 'listen' ? -0.06 : m === 'look' ? 0.2 : m === 'search' ? 0.1 * Math.sin(a.t * 3) : m === 'wind' ? -0.4 * smooth(k * 1.6) : m === 'swing' ? 0.62 : m === 'rest' ? 0.36 + 0.05 * Math.sin(a.t * 7)
      : m === 'fetch' ? 0.42 : m === 'scoop' || m === 'pick' ? 0.75 : m === 'dump' ? -0.42 * Math.sin(k * Math.PI) : m === 'nudge' ? 0.55 + 0.12 * Math.sin(a.t * 14) : m === 'reel' ? -0.5 * Math.cos(k * 5) * (1 - k) : m === 'blind' ? 0.2 * Math.sin(a.t * 11) : m === 'dizzy' ? 0.3 * Math.sin(a.t * 5) : m === 'aimToss' ? -0.3 : m === 'glance' ? -0.16 : m === 'crank' ? 0.16 + 0.09 * Math.sin(f.wheel) : 0
    // Lying down: over backwards when the bucket pulled him, otherwise on his face.
    const back = m === 'fallen' ? (e.hitDx * s < 0 ? -1.5 : 1.45) * (1 - smooth((k - 0.8) / 0.2)) : m === 'sleep' ? 1.42 : 0
    a.lean.step(back ? back * s : lean * s + clamp(e.vx * 0.0004, -0.15, 0.15), back ? 13 : 11, back ? 0.62 : 0.5, dt)
    a.hood.step(m === 'listen' || m === 'glance' ? -0.3 * s : m === 'search' ? 0.3 * Math.sin(a.t * 2.6) : a.lean.x * 0.25, 12, 0.35, dt)
    a.load.step(clamp(-(e.vx - a.lastV) * 0.05, -0.9, 0.9) + a.lean.x * 0.3, 10, 0.18, dt)
    a.lastV = ease(a.lastV, e.vx, 9, dt)
    a.bob = Math.abs(e.vx) > 12 && e.grounded ? Math.abs(Math.sin(a.t * 6 + e.id)) * 3 : Math.sin(a.t * 2 + e.id) * 1.2

    // Where the eyes go: to the noise, to whoever is close, or to the work.
    const n = w.balls[Math.hypot(w.balls[0].x - e.x, w.balls[0].y - e.y) < Math.hypot(w.balls[1].x - e.x, w.balls[1].y - e.y) ? 0 : 1]
    const at = m === 'work' || m === 'crank' ? [e.x + s * 90, e.y + 40] : m === 'fetch' || m === 'pick' ? [f.load.x, f.load.y] : m === 'listen' || m === 'look' || m === 'glance' ? [f.tx, f.ty] : m === 'help' || m === 'nudge' ? [f.tx, e.y + 40] : [n.x, n.y]
    const lx = at[0]! - e.x, ly = at[1]! - e.y, l = Math.hypot(lx, ly) || 1
    a.lookX = ease(a.lookX, clamp((lx / l) * 5, -5, 5), 9, dt); a.lookY = ease(a.lookY, clamp((ly / l) * 3.4, -3.4, 3.4), 9, dt)
    a.next -= dt; if (a.next < 0) { a.blink = 0.14; a.next = 1.4 + Math.random() * 4 }
    a.blink = Math.max(0, a.blink - dt)
    a.wide = ease(a.wide, m === 'startle' || m === 'fetch' || m === 'ride' || m === 'reel' || m === 'tumble' ? 1.5 : m === 'listen' || m === 'glance' || m === 'curious' ? 1.24 : m === 'wind' || m === 'swing' || m === 'poise' || m === 'dive' || m === 'aimToss' ? 0.62 : m === 'fallen' || m === 'dizzy' ? 0.4 : m === 'sleep' ? (f.t < 2.4 ? 1.35 : 0) : 1, 12, dt)
    a.warm = ease(a.warm, m === 'sleep' || m === 'perch' || m === 'curious' ? 1 : 0, 5, dt)

    // Feet: each stays put until the body has moved on, then takes a step, one after the other.
    const walks = e.grounded && m !== 'fallen' && m !== 'sleep' && m !== 'ride'
    for (const i of [0, 1]) {
      const side = i === 0 ? -9 : 9, want = e.x + side + clamp(e.vx * 0.16, -34, 34), j = i * 2
      if (!walks) { const kick = m === 'fallen' ? Math.sin(a.t * 15 + i * 2.4) * 13 : m === 'sleep' ? 0 : Math.sin(a.t * 12 + i * 3) * 8, q = a.lean.x, oy = 40 * Math.cos(q); a.feet[j] = ease(a.feet[j]!, e.x + side * 0.6 - Math.sin(q) * 42 + kick, 22, dt); a.feet[j + 1] = ease(a.feet[j + 1]!, Math.min(floor, e.y + oy + kick * 0.6), 22, dt); a.go[i] = 1; continue }
      if (a.go[i]! >= 1) { a.feet[j + 1] = floor; if (Math.abs(a.feet[j]! - want) > (Math.abs(e.vx) > 20 ? 24 : 13) && a.go[1 - i]! >= (Math.abs(e.vx) > 150 ? 0.4 : 0.85)) { a.go[i] = 0; a.from[j] = a.feet[j]!; a.from[j + 1] = a.feet[j + 1]! } } else {
        const g = a.go[i] = Math.min(1, a.go[i]! + dt * (5 + Math.abs(e.vx) * 0.026))
        a.feet[j] = lerp(a.from[j]!, want + clamp(e.vx * 0.05, -14, 14), smooth(g)); a.feet[j + 1] = floor - Math.sin(g * Math.PI) * (9 + Math.abs(e.vx) * 0.035)
      }
    }
    if (e.kind === 'listener') this.ears(e, a, dt)
    else this.hands(w, e, a, dt)
  }

  private ears(e: Enemy, a: Actor, dt: number): void {
    const f = e.folk!, m = f.mood
    a.flap += dt * (m === 'hang' || m === 'perch' || m === 'sleep' || m === 'tumble' ? 1.5 : m === 'dive' ? 4 : 22 + Math.abs(e.vy) * 0.02)
    // The ear on the side of the noise turns to it; when it is quiet they wander.
    const turn = f.heard < 1.2 ? clamp((f.tx - e.x) / 300, -1, 1) : Math.sin(a.t * 0.9 + e.id) * 0.4, fold = m === 'dive' ? 1.9 : m === 'tumble' || m === 'sleep' ? 2.3 : m === 'startle' ? -0.25 : m === 'poise' ? 1.3 : 0
    const twitch = f.heard < 0.35 ? Math.sin(a.t * 48) * 0.16 : 0
    a.earL.step(-0.42 + turn * 0.36 - fold + twitch, 15, 0.3, dt); a.earR.step(0.42 + turn * 0.36 + fold + twitch, 15, 0.3, dt)
  }

  private hands(w: World, e: Enemy, a: Actor, dt: number): void {
    const f = e.folk!, s = e.face, m = f.mood, k = clamp01(f.t / f.dur), x = e.x, y = e.y
    let t: number[] // far hand, near hand
    const strap = [x - s * 2, y - 8, x + s * 13, y - 1]
    if (e.kind === 'winder') {
      const hub = w.decor.find((d) => d.kind === 'wheel' && Math.abs(d.x - e.homeX) < 400), hx = hub?.x ?? x, hy = hub?.y ?? y, c = f.wheel, gx = hx - Math.cos(c) * 58, gy = hy - Math.sin(c) * 58
      t = m === 'ride' ? [lerp(x, hx, 0.5), lerp(y, hy, 0.5), lerp(x, hx, 0.42), lerp(y, hy, 0.42)] : m === 'aimToss' ? [gx, gy, x - s * (20 + 26 * smooth(k * 2)), y - 60 * smooth(k * 2)] : m === 'dizzy' ? [x - 26, y + 10 + Math.sin(a.t * 8) * 8, x + 26, y + 10 - Math.sin(a.t * 8) * 8] : m === 'back' || m === 'sleep' ? [x - s * 16, y + 14, x + s * 16, y + 14] : [gx, gy, gx + 5, gy + 4]
    } else if (m === 'listen') t = [x + s * 6, y + 6, x + s * 25, y - 42] // a hand behind the ear
    else if (m === 'wind') t = [x + s * 30, y - 8, x - s * 34, y - 34 - 10 * k]
    else if (m === 'swing') { const q = -2.4 + 3.1 * k; t = [x - s * 24, y - 4, x + s * Math.cos(q) * 58, y + Math.sin(q) * 54] }
    else if (m === 'scoop' || m === 'pick') t = [x + s * 26, y + 26, x + s * (30 + 8 * Math.sin(a.t * 6)), y + 24 - 14 * Math.max(0, Math.sin(a.t * 6))]
    else if (m === 'fetch') t = [x + s * 38, y - 12 + Math.sin(a.t * 16) * 9, x + s * 42, y - 4 - Math.sin(a.t * 16) * 9]
    else if (m === 'blind') t = [x - 10, y - 38, x + 12, y - 36]
    else if (m === 'nudge') t = [x + s * 42, y + 22, x + s * (44 + 8 * Math.sin(a.t * 14)), y + 18]
    else if (m === 'fallen' || m === 'reel') t = [x - 30, y - 20 + Math.sin(a.t * 17) * 16, x + 30, y - 20 - Math.sin(a.t * 17) * 16]
    else if (m === 'sleep') t = [x - s * 8, y + 14, x + s * 20, y + 16]
    else if (m === 'rest') t = [x + s * 14, y + 22, x + s * 18, y + 24] // hands on his knees
    else if (f.load.on) t = strap
    else t = [x - s * 14, y + 12 + Math.sin(a.t * 6) * 4, x + s * 15, y + 12 - Math.sin(a.t * 6) * 4]
    const rate = m === 'swing' || m === 'ride' ? 40 : 15
    for (const i of [0, 1]) { a.hx[i] = ease(a.hx[i]!, t[i * 2]!, rate, dt); a.hy[i] = ease(a.hy[i]!, t[i * 2 + 1]!, rate, dt) }
  }

  // --- drawing -----------------------------------------------------------------------------

  draw(p: FullPainter, w: World, b: number, v: View): void {
    if (w.freeze > 0) b = 1
    for (const e of w.enemies) {
      const a = this.actors.get(e.id)
      if (!e.folk || !a || Math.abs(e.x - v.x) > v.w * 0.6 + 260) continue
      const x = lerp(e.px, e.x, b), y = lerp(e.py, e.y, b)
      this.warn(p, e, x, y)
      if (e.kind === 'listener') this.listener(p, e, a, x, y)
      else this.person(p, w, e, a, x, y)
    }
    for (const s of w.shots) {
      const x = lerp(s.px, s.x, b), y = lerp(s.py, s.y, b), c = s.side === 'enemy' ? HOT : WARM
      p.glow(x, y, 58, c, 0.5); p.line(x, y, x - s.vx * 0.09, y - s.vy * 0.09, 14, c, 0.35, 1)
      p.sprite(this.art.cog, x, y, 0.84, 0.84, w.t * 11)
    }
  }

  /** Something is about to come: a cold ring closes on them. */
  private warn(p: FullPainter, e: Enemy, x: number, y: number): void {
    if (e.act !== 'windup') return
    const k = clamp01(e.folk!.t / e.folk!.dur)
    p.ring(x, y, lerp(e.r + 74, e.r + 10, k), 2 + 2.6 * k, HOT, 0.25 + 0.7 * k)
    if (e.kind === 'dredger') p.arc(x, y, 92, 5, e.face > 0 ? -1.2 : Math.PI - 0.7, e.face > 0 ? 0.7 : Math.PI + 1.2, HOT, 0.3 * k)
    else p.line(x, y, e.aimX, e.aimY, 2, HOT, 0.12 + 0.3 * k, 7)
  }

  private limb(p: FullPainter, ax: number, ay: number, bx: number, by: number, l1: number, l2: number, bend: number, w: number, color: number): void {
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1
    const most = l1 + l2 - 0.5
    if (d > most) { bx = ax + (dx / d) * most; by = ay + (dy / d) * most; dx = bx - ax; dy = by - ay; d = most }
    const q = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - q * q)) * bend
    const kx = ax + (dx / d) * q - (dy / d) * h, ky = ay + (dy / d) * q + (dx / d) * h
    p.line(ax, ay, kx, ky, w + 5, LINE); p.line(kx, ky, bx, by, w + 4.4, LINE)
    p.line(ax, ay, kx, ky, w, color); p.line(kx, ky, bx, by, w * 0.86, color)
  }

  private eyes(p: FullPainter, e: Enemy, a: Actor, x: number, y: number, s: number, gap: number, size: number): void {
    const f = e.folk!, m = f.mood, open = a.blink > 0 && m !== 'sleep' ? 0.12 : a.wide
    if (open < 0.04) return
    const mad = m === 'wind' || m === 'swing' || m === 'aimToss' || m === 'poise' || m === 'dive', c = a.warm > 0.5 ? WARM : mad ? HOT : COLD
    p.glow(x + s * 2, y, 32 * size, c, 0.34 + (mad ? 0.3 : 0) + 0.3 * a.warm)
    for (const i of [-1, 1]) { const ex = x + a.lookX * size + i * gap, ey = y + a.lookY * size; p.ellipse(ex, ey, 3.1 * size, Math.max(0.7, 4.3 * size * open), mad ? i * 0.45 : 0, a.warm > 0.5 ? 0xfff0cc : 0xe2fff8) }
  }

  private person(p: FullPainter, w: World, e: Enemy, a: Actor, x: number, y: number): void {
    const A = this.art, f = e.folk!, s = e.face, m = f.mood, lying = m === 'sleep' || m === 'fallen', q = a.lean.x, breath = 1 + 0.014 * Math.sin(a.t * (m === 'rest' ? 7 : 2.2) + e.id)
    // Hips and shoulders follow the lean; lying down the hips come to the floor.
    const hx = x, hy = y + (lying ? 14 * smooth(Math.abs(q)) : -a.bob * 0.6) + 2, up = (d: number): [number, number] => [hx + Math.sin(q) * d, hy - Math.cos(q) * d]
    const [sx, sy] = up(26)
    const flash = e.hitT < 0.06 ? 1 : 0
    const bag = (): void => {
      if (!f.load.on || e.kind !== 'dredger') return
      const out = m === 'swing' || m === 'wind', [bx, by] = up(24), ax = out ? a.hx[1]! : bx - s * 29 * Math.cos(q), ay = out ? a.hy[1]! + 14 : by + Math.sin(q) * -s * 10 + 2, an = out ? (m === 'swing' ? s * (f.t / f.dur) * 2.4 - s * 0.8 : -s * 0.5) : q + a.load.x * 0.5
      if (!out) p.line(sx, sy - 6, ax, ay - 16, 4, LINE)
      if (f.fill > 0.08) p.sprite(A.silt, ax + Math.sin(an) * 18, ay - Math.cos(an) * 18 + 8 * (1 - f.fill), 1, 0.5 + 0.6 * f.fill, an)
      p.sprite(A.bucket, ax, ay, 1, 1, an, 1, 0xffffff, flash)
    }
    const back = m !== 'swing' && m !== 'wind'
    this.limb(p, hx - 6 * s, hy + 4, a.feet[s > 0 ? 0 : 2]!, a.feet[s > 0 ? 1 : 3]! - 3, 21, 22, -s, 5.4, SKIN_FAR)
    p.sprite(A.foot, a.feet[s > 0 ? 0 : 2]!, a.feet[s > 0 ? 1 : 3]!, s, 1, lying ? q * 0.6 : 0, 1, 0xc0a8a8)
    this.limb(p, sx - 3 * s, sy, a.hx[0]!, a.hy[0]!, 27, 28, s, 5, SKIN_FAR)
    p.sprite(A.hand, a.hx[0]!, a.hy[0]!, 0.9, 0.9, 0, 1, 0xc0a8a8)
    if (back) bag()
    this.limb(p, hx + 5 * s, hy + 4, a.feet[s > 0 ? 2 : 0]!, a.feet[s > 0 ? 3 : 1]! - 3, 21, 22, -s, 6, SKIN)
    p.sprite(A.foot, a.feet[s > 0 ? 2 : 0]!, a.feet[s > 0 ? 3 : 1]!, s, 1, lying ? q * 0.6 : 0)
    // The hood sinks over his eyes when he is hit from above.
    const down = m === 'blind' ? 1.18 : 1
    p.sprite(e.kind === 'winder' ? A.apron : A.coat, hx, hy, s * breath * (m === 'blind' ? 1.08 : 1), down * (2 - breath) * (m === 'blind' ? 0.86 : 1), q + a.hood.x * 0.3, 1, 0xffffff, flash)
    if (m !== 'blind') { const [ex, ey] = up(e.kind === 'winder' ? 34 : 30); this.eyes(p, e, a, ex + s * 6 * Math.cos(q) + a.hood.x * 8, ey + s * 6 * Math.sin(q), s, 5.4, 1) }
    this.limb(p, sx + 4 * s, sy + 2, a.hx[1]!, a.hy[1]!, 27, 29, s, 6, SKIN)
    p.sprite(A.hand, a.hx[1]!, a.hy[1]!)
    if (!back) bag()
    if (e.kind === 'winder' && m === 'aimToss') p.sprite(A.cog, a.hx[1]!, a.hy[1]! - 12, 0.84, 0.84, w.t * 3)
    if (e.kind === 'dredger' && !f.load.on) { if (f.fill > 0.1) p.sprite(A.silt, f.load.x, f.load.y - 12, 1, 0.8, f.load.a); p.sprite(A.bucket, f.load.x, f.load.y, 0.9, 0.9, f.load.a) }
    // Stars for the dizzy are a cliche; a hum that will not stop is what a bell has.
    if (m === 'dizzy' || m === 'blind') for (let i = 0; i < 2; i++) p.arc(x + a.hood.x * 20, y - 62, 15 + i * 7, 2, a.t * 5 + i * 2, a.t * 5 + i * 2 + 2.2, COLD, 0.6)
    if (m === 'listen') for (let i = 0; i < 3; i++) p.arc(x + s * 34, y - 44, 8 + i * 7, 2, s > 0 ? -0.7 : Math.PI - 0.7, s > 0 ? 0.7 : Math.PI + 0.7, COLD, 0.75 * (1 - i * 0.28) * smooth(1 - f.t / f.dur))
  }

  private listener(p: FullPainter, e: Enemy, a: Actor, x: number, y: number): void {
    const A = this.art, f = e.folk!, s = e.face, m = f.mood, hang = m === 'hang', still = hang || m === 'perch' || m === 'sleep' || m === 'tumble'
    const turn = hang ? Math.PI + Math.sin(a.t * 0.8 + e.id) * 0.09 : m === 'sleep' ? 1.3 * s : m === 'tumble' ? Math.sin(a.t * 9) * 1.1 : m === 'dive' ? Math.atan2(e.vy, e.vx) + Math.PI / 2 : clamp(e.vx * 0.0011, -0.4, 0.4)
    const c = Math.cos(turn), q = Math.sin(turn), put = (dx: number, dy: number): [number, number] => [x + c * dx - q * dy, y + q * dx + c * dy], flash = e.hitT < 0.06 ? 1 : 0
    if (hang) p.line(x, y - 24, x, y - 60, 3, LINE)
    const beat = still ? 1.15 + 0.03 * Math.sin(a.flap) : m === 'dive' ? 1.35 : Math.sin(a.flap) * 0.95 - 0.1
    for (const side of [-1, 1]) {
      const [wx, wy] = put(side * 11, 2)
      // At rest the wings lie round the body like a coat.
      p.sprite(A.wing, wx, wy, side * (still ? 0.42 : 0.86), still ? 0.92 : 0.86, turn + side * beat, 1, 0xd8c4c4, flash); p.sprite(A.wing, wx, wy + 6, side * (still ? 0.34 : 0.6), still ? 0.8 : 0.62, turn + side * (beat * 0.8 + 0.5), 1, 0xb49a9e, flash)
    }
    for (const side of [-1, 1]) { const [ex, ey] = put(side * 8, -18); p.sprite(A.ear, ex, ey, 0.92, 0.92, turn + (side < 0 ? a.earL.x : a.earR.x), 1, 0xffffff, flash) }
    p.sprite(A.fur, x, y, 0.92, 0.92 + 0.02 * Math.sin(a.t * 3), turn, 1, 0xffffff, flash)
    for (const side of [-1, 1]) { const [ax, ay] = put(side * 7, 20), [bx, by] = put(side * 8, hang ? 27 : 28 + (still ? 0 : Math.sin(a.t * 9 + side) * 3)); p.line(ax, ay, bx, by, 5, LINE); p.line(ax, ay, bx, by, 2, SKIN) }
    const [gx, gy] = put(0, -8)
    const lx = a.lookX, ly = a.lookY; if (hang) { a.lookX = -lx * 0.6; a.lookY = -ly * 0.4 }
    if (!(hang && f.nerve < 0.12 && f.heard > 2)) this.eyes(p, e, a, gx, gy, s, 5.6, 1.12)
    a.lookX = lx; a.lookY = ly
  }
}
