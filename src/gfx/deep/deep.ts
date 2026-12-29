// The Well as a picture (ART.md): a dark place with light hanging in the air behind it. From back to front:
// the colour of the mist, three layers of the city dissolving in it, veils between them, the ground one
// plays on, and a black, blurred frame in front of everything. Reads the simulation, never changes it.

import { define, num } from '../../tuning.ts'
import { settings } from '../../settings.ts'
import type { SimEvent, Solid, World } from '../../sim/types.ts'
import type { Sprite, View } from '../api.ts'
import { Atlas, rng } from '../brush.ts'
import { clamp, clamp01, ease, lerp, smooth } from '../look.ts'
import { MeshBuilder, SheetBuilder, mix } from '../mesh.ts'
import type { FullPainter, Mesh, MeshLook } from '../painter.ts'
import { open, slabs, type Edge } from '../terrain.ts'
import { MASS, drawDeep, type DeepArt } from './art.ts'

export const Mood = define('The Well', {
  hush: num(0.34, 0, 1, 0.02, 'Colour taken by the Hush', 'How grey a place is before its bell has rung'),
  dim: num(0.95, 0.3, 1, 0.02, 'Light left by the Hush'),
  frame: num(0.96, 0, 1, 0.02, 'Black frame in front'),
  edges: num(1, 0, 1, 0.02, 'Dark corners'),
  veil: num(1, 0, 2, 0.05, 'Mist between the layers'),
  motes: num(1, 0, 1, 0.05, 'Dust in the light'),
})

/** Pools of light in the mist: where, how wide and high, how strong. Every stretch of the Well has its own. */
const LIGHTS: [number, number, number, number, number][] = [
  [620, -330, 760, 620, 1], [1750, -240, 620, 420, 0.55], [2860, -300, 980, 470, 0.92], [3900, -420, 520, 420, 0.5],
  [4640, -470, 780, 560, 0.86], [5450, -760, 760, 620, 0.8], [6120, -980, 620, 430, 0.62], [6900, -940, 420, 380, 0.4],
  [7820, -900, 1250, 900, 1.12], [7850, 40, 900, 460, 0.45], [9040, -860, 520, 330, 0.66], [10300, -1180, 1050, 1250, 1.05], [11740, -980, 760, 760, 1.16],
]
const BLACK = 0x0c0710, NIGHT = 0x2b1230, ROSE = 0x8c3552, GOLD = 0xec8f5c, SUN = 0xffe3a8

export class Deep {
  readonly art: DeepArt
  private readonly p: FullPainter
  private made = ''
  private air: Mesh | null = null
  private mass: Mesh | null = null
  private ground: Mesh | null = null
  private layers: { mesh: Mesh; depth: number; veil: Mesh | null }[] = []
  private frame: Mesh | null = null
  private t = 0
  private live = 0 // how far the place has woken, for the eye
  private readonly rand = rng(77)
  private readonly motes = new Float32Array(90 * 4) // x, y inside the view (0..1), size, own rhythm
  private readonly rings: { x: number; y: number; r: number; t: number }[] = []
  private swing = 0; private vswing = 0; private tongue = 0; private vtongue = 0

  constructor(p: FullPainter) {
    this.p = p
    const at = new Atlas(2048)
    this.art = drawDeep(at)
    at.finish(p)
    for (let i = 0; i < this.motes.length; i++) this.motes[i] = this.rand()
  }

  build(w: World): void {
    const key = w.solids.map((s) => s.kind + s.pts.join()).join('|')
    if (key === this.made) return
    this.made = key
    const p = this.p, art = this.art, r = rng(31), any = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!
    for (const m of [this.air, this.mass, this.ground, this.frame, ...this.layers.flatMap((l) => [l.mesh, l.veil])]) if (m) p.freeMesh(m)
    const { x0, x1, y0, y1 } = w.bounds, body = w.solids.filter((s) => s.kind === 'solid')
    /** The surface under a point of the level, for standing distant things on. */
    const floor = (x: number): number => {
      let y = 200
      for (const s of body) if (x >= s.x0 && x <= s.x1 && s.y1 > 500 && s.y0 > -1200) y = Math.min(y, s.y0)
      return y
    }

    const air = new MeshBuilder(), step = 170
    for (let x = x0 - 1500; x < x1 + 1500; x += step) for (let y = y0 - 700; y < y1 + 900; y += step) air.flat([x, y, x + step, y, x + step, y + step, x, y + step], tone)
    this.air = p.mesh(air.data())

    this.layers = ([[art.far, 0.16, 0.95, 0.5], [art.mid, 0.4, 1, 0.62], [art.near, 0.7, 1, 0.8]] as const).map(([list, depth, a, next], i) => {
      const m = new SheetBuilder(), v = new SheetBuilder(), half = 1000, span = [430, 520, 610][i]!
      for (let x = x0 * depth - half; x < x1 * depth + half; x += span * (0.72 + r() * 0.62)) {
        const wx = clamp(x / depth, x0, x1), fy = REF + (floor(wx) - REF) * depth, hang = list.length - 1
        // The last drawing of the nearer lists hangs from above, the others stand.
        const fromAbove = i > 0 && r() < 0.3, s = fromAbove ? list[hang]! : list[Math.floor(r() * (i > 0 ? hang : list.length))]!
        const k = (0.8 + r() * 0.5) * (i === 0 ? 1.1 : 1)
        if (fromAbove) m.put(s, x, fy - 900 - r() * 160, r() < 0.5 ? -k : k, k, 0, a)
        else m.put(s, x, fy + 120 + r() * 60, r() < 0.5 ? -k : k, k, 0, a)
      }
      for (let x = x0 * next - half; x < x1 * next + half; x += 330) {
        const wx = clamp(x / next, x0, x1), fy = REF + (floor(wx) - REF) * next, k = strength(wx, floor(wx) - 260)
        v.put(any(art.mist), x + r() * 120, fy - 60 - r() * 90, 1.5 + r(), 1.3 + r() * 0.5, 0, (0.22 + 0.5 * k) * Mood.veil, mix(ROSE, GOLD, k))
        if (r() < 0.4) v.put(any(art.mist), x + r() * 200, fy - 420 - r() * 260, 1.8 + r(), 1.4, 0, (0.08 + 0.26 * k) * Mood.veil, mix(ROSE, GOLD, k * 0.8))
      }
      return { mesh: p.mesh(m.data()), depth, veil: p.mesh(v.data()) }
    })

    const mass = new MeshBuilder()
    for (const s of body) for (const q of slabs(s.pts, 400)) mass.flat(q, MASS)
    this.mass = p.mesh(mass.data())
    this.ground = p.mesh(this.surface(w, body, r, any))

    const f = new SheetBuilder(), d = FRONT
    for (let x = x0 * d - 1200; x < x1 * d + 1200; x += 620 + r() * 900) {
      const wx = clamp(x / d, x0, x1), fy = REF + (floor(wx) - REF) * d
      f.put(any(art.low), x, fy + 480 + r() * 40, (r() < 0.5 ? -1 : 1) * (1 + r() * 0.5), 1 + r() * 0.35)
      if (r() < 0.72) f.put(any(art.over), x + 300, fy - 830 - r() * 60, (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.5), 0.8 + r() * 0.5)
    }
    this.frame = p.mesh(f.data())
  }

  /** The skin of the ground, what stands on it, and what hangs from it. */
  private surface(w: World, body: Solid[], r: () => number, any: <T>(l: readonly T[]) => T): ReturnType<SheetBuilder['data']> {
    const m = new SheetBuilder(), art = this.art, edges = body.flatMap((s) => open(s, body))
    for (const d of w.decor) {
      const s = art.decor[d.kind]
      if (d.kind === 'shaft') { m.put(art.beam, d.x, d.y - 180, d.size * 1.5, d.size * 1.25, 0.06, 0.5, 0xffc88c); continue }
      if (d.kind === 'water') { m.put(s, d.x, d.y + 1, (d.w ?? 700) / 700, 1, 0, 0.85); continue }
      if (d.kind === 'wick' || d.kind === 'wheel') continue // alive, drawn every frame
      m.put(s, d.x, d.y + 4, d.flip ? -d.size : d.size, d.size)
    }
    const lay = (e: Edge, list: readonly Sprite[], tall: number, tint: number, dy = 0): void => {
      const L = 300, n = Math.max(1, Math.round(e.len / L)), step = e.len / n, c = (e.bx - e.ax) / e.len, s = (e.by - e.ay) / e.len
      for (let i = 0; i < n; i++) {
        const q = any(list), at = (i + 0.5) * step, k = (step + 26) / q.w
        m.put(q, e.ax + c * at + e.nx * dy, e.ay + s * at + e.ny * dy, r() < 0.5 ? -k : k, tall * (0.94 + r() * 0.12), e.turn, 1, tint)
      }
    }
    // Ceilings first, then walls, and what can be stood on last and brightest.
    for (const e of edges) if (e.ny > 0.35) lay({ ...e, turn: e.turn + Math.PI }, art.hang, 0.85 + r() * 0.4, 0xffffff, -4)
    for (const e of edges) if (e.ny >= -0.4 && e.ny <= 0.35) lay(e, art.wall, 0.9, e.nx < 0 ? 0xf4e4d8 : 0xb09a92)
    for (const e of edges) if (e.ny < -0.4) lay(e, art.top, 1, 0xffffff)
    for (const s of w.solids) {
      if (s.kind !== 'ledge') continue
      const L = s.x1 - s.x0, n = Math.max(1, Math.round(L / 290)), step = L / n
      for (let i = 0; i < n; i++) m.put(any(art.ledge), s.x0 + (i + 0.5) * step, s.y0, ((step + 4) / 300) * (r() < 0.5 ? -1 : 1), 1)
    }
    return m.data()
  }

  event(e: SimEvent, w: World): void {
    if (e.type === 'noise') { this.rings.push({ x: e.x, y: e.y, r: e.reach, t: 0 }); if (this.rings.length > 6) this.rings.shift() }
    if (e.type === 'bell') { this.vswing += e.dx >= 0 ? 1.5 : -1.5; this.vtongue -= 3 }
    if (e.type === 'retry') this.live = w.awake
  }

  update(w: World, dt: number): void {
    this.live = ease(this.live, w.awake, 3, dt)
    // Where the Hush lies nothing moves, except for a moment where a sound passes.
    let stir = 0
    for (const n of this.rings) { n.t += dt; stir = Math.max(stir, 1 - n.t / 1.4) }
    while (this.rings.length && this.rings[0]!.t > 1.6) this.rings.shift()
    this.t += dt * (w.held.on ? 0 : 0.12 + 0.88 * Math.max(this.live, clamp01(stir) * 0.8))
    this.vswing += (-this.swing * 5.5 - this.vswing * 0.35) * dt; this.swing += this.vswing * dt
    this.vtongue += (-(this.tongue - this.swing * 0.5) * 9 - this.vtongue * 0.5) * dt; this.tongue += this.vtongue * dt
  }

  private readonly look: Required<MeshLook> = { depth: 1, x: 0, y: 0, refY: REF_Y, tint: 0xffffff, tintA: 1, time: 0 }
  private sheet(m: Mesh, depth: number, a = 1, x = 0): void {
    const l = this.look
    l.depth = depth; l.tintA = a; l.x = x; l.time = this.t
    this.p.drawSheet(m, l)
  }

  private grade(): void {
    const k = this.live
    // Not plain grey: a sky after the sun has gone.
    this.p.grade(mix(0xd8c4cc, 0xffffff, k), Mood.hush * (1 - k))
  }

  back(w: World, v: View): void {
    if (!this.air || !this.mass || !this.ground) return
    const p = this.p, bright = lerp(Mood.dim, 1.12, this.live)
    this.grade()
    p.drawPaper(this.air, 0, 0, 0.05, 0.1)
    if (!settings.highContrast) for (const l of this.layers) {
      this.sheet(l.mesh, l.depth, 1)
      if (l.veil) this.sheet(l.veil, l.depth + 0.1, bright, Math.sin(this.t * 0.11 + l.depth * 9) * 60)
    }
    // The heart of each pool lies in front of the distance, so everything there turns to silhouette.
    for (const [x, y, rx, ry, k] of LIGHTS) if (Math.abs(x - v.x) < v.w * 0.6 + rx) p.sprite(this.art.pool, x, y, (rx * 1.5) / 400, (ry * 1.5) / 400, 0, 0.62 * Math.min(1, k) * bright, mix(0xf0a878, 0xffd28c, this.live))
    this.p.grade(0xffffff, 0)
    // Colour comes back for a moment where a sound passes through.
    for (const n of this.rings) {
      const k = clamp01(n.t / 0.5), a = (1 - clamp01((n.t - 0.25) / 1.35)) * (1 - this.live * 0.7)
      p.sprite(this.art.pool, n.x, n.y, (n.r * 2 * smooth(k)) / 400, (n.r * 2 * smooth(k)) / 400, 0, a * 0.36, 0xffa45e)
    }
    this.wheels(w)
    this.grade()
    this.p.drawPaper(this.mass, 0, 0, 0, 0.02)
    this.sheet(this.ground, 1)
    this.p.grade(0xffffff, 0)
    this.things(w, v)
  }

  private wheels(w: World): void {
    for (const d of w.decor) if (d.kind === 'wheel') this.p.sprite(this.art.decor.wheel, d.x, d.y, d.size, d.size, w.enemies.find((e) => e.kind === 'winder' && Math.abs(e.homeX - d.x) < 400)?.folk?.wheel ?? 0, 1, mix(0xb8a6a4, 0xffffff, this.live))
  }

  /** Gates, crates, the bell, lamps: whatever changes while one plays. */
  private things(w: World, v: View): void {
    const p = this.p, art = this.art, seen = (x: number, r: number): boolean => Math.abs(x - v.x) < v.w * 0.6 + r
    for (const s of w.solids) {
      if (s.kind === 'crate' && s.on && seen(s.x0, 100)) p.sprite(art.crate, (s.x0 + s.x1) / 2, s.y1, (s.x1 - s.x0) / 80, (s.y1 - s.y0) / 80)
      if (s.kind !== 'gate' || !seen(s.x0, 200)) continue
      const shut = (this.shut.get(s.id) ?? (s.on ? 1 : 0)), h = s.y1 - s.y0
      const now = ease(shut, s.on ? 1 : 0, s.on ? 14 : 3, 1 / 60)
      this.shut.set(s.id, now)
      p.sprite(art.gate, (s.x0 + s.x1) / 2, s.y0 - h * (1 - now) * 0.94, 1, h / 420)
    }
    for (const b of w.bells) if (b.great && seen(b.x, 300)) {
      p.sprite(art.tongue, b.x - Math.sin(this.swing) * 150, b.y - b.r - 30 + Math.cos(this.swing) * 150, 1, 1, this.tongue)
      p.sprite(art.bell, b.x, b.y - b.r - 50, 1, 1, this.swing)
    }
    for (const c of w.checkpoints) if (seen(c.x, 200)) this.lamp(c.x + 74, c.y - 128, c.lit ? 1 : 0.0, 1)
    for (const d of w.decor) if (d.kind === 'lamp' && seen(d.x, 300)) this.lamp(d.x + 34 * d.size, d.y - 152 * d.size, 0.3 + 0.7 * this.live, d.size)
  }
  private readonly shut = new Map<number, number>()

  private lamp(x: number, y: number, on: number, size: number): void {
    if (on <= 0.01) return
    const p = this.p, f = 0.92 + 0.08 * Math.sin(this.t * 7 + x) * Math.sin(this.t * 3.1)
    p.sprite(this.art.pool, x, y, 0.8 * size * f, 0.8 * size * f, 0, 0.42 * on, 0xf0a850)
    p.sprite(this.art.flame, x, y, 0.62 * size * f, 0.72 * size * f, 0, on, 0xffe2ae)
  }

  /** After everybody has been drawn: dust in the light, the black frame, the dark corners. */
  front(w: World, v: View): void {
    if (!this.frame) return
    const p = this.p, art = this.art, m = this.motes, n = Math.round((m.length / 4) * Mood.motes)
    for (let i = 0; i < n; i++) {
      const depth = 0.5 + m[i * 4 + 2]! * 0.9, W = v.w * 1.2, H = v.h * 1.2, q = m[i * 4 + 3]!
      const wx = m[i * 4]! * W + this.t * (7 + 12 * q) + Math.sin(this.t * 0.5 + q * 40) * 16, wy = m[i * 4 + 1]! * H - this.t * (5 + 7 * q)
      const x = v.x - W / 2 + (((wx - v.x * depth) % W) + W) % W, y = v.y - H / 2 + (((wy - v.y * depth) % H) + H) % H
      const light = strength(x, y), k = (0.16 + light) * (0.45 + 0.55 * Math.sin(this.t * (0.6 + q) + q * 30) ** 2) * (0.35 + 0.65 * Math.max(this.live, 0.3))
      if (k > 0.05) p.sprite(art.mote, x, y, 0.22 + 0.5 * m[i * 4 + 2]!, undefined, 0, Math.min(0.85, k), 0xffe6bd)
    }
    if (Mood.frame > 0) { p.grade(0xffffff, 0); this.sheet(this.frame, FRONT, Mood.frame) }
    p.space('screen')
    const e = Mood.edges * (w.held.on ? 1.25 : 1)
    p.sprite(art.edge, p.width / 2, 450, p.width / 318, 900 / 178, 0, Math.min(1, e))
    p.space('world')
  }
}

const REF_Y = -300, REF = REF_Y, FRONT = 1.32

/** How much light hangs in the air at a point, 0..1 and a little more. */
function strength(x: number, y: number): number {
  let k = 0
  for (const [lx, ly, rx, ry, s] of LIGHTS) { const u = (x - lx) / rx, v = (y - ly) / ry, d = u * u + v * v; if (d < 1) k += s * (1 - d) * (1 - d) }
  return Math.min(1.25, k)
}
function tone(x: number, y: number): number {
  const k = strength(x, y)
  if (k < 0.12) return mix(BLACK, NIGHT, k / 0.12)
  if (k < 0.42) return mix(NIGHT, ROSE, (k - 0.12) / 0.3)
  if (k < 0.72) return mix(ROSE, GOLD, (k - 0.42) / 0.3)
  return mix(GOLD, SUN, (k - 0.72) / 0.34)
}
