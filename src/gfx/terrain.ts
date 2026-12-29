// The page and everything drawn on it that never moves: paper, distant studies, the ground with its
// contours, light and hatching, what grows on it. Laid out once when a room loads, then a few draws a frame.

import { C } from '../palette.ts'
import { settings } from '../settings.ts'
import type { Solid, World } from '../sim/types.ts'
import type { Sprite } from './api.ts'
import { Atlas, paperGrain, rng } from './brush.ts'
import { clamp01, lerp, smooth } from './look.ts'
import { MeshBuilder, SheetBuilder, mix, type MeshData } from './mesh.ts'
import type { FullPainter, Mesh, MeshLook } from './painter.ts'
import { drawStudies, type Rand, type Studies } from './studies.ts'

// The mood changes slowly as one goes: a new colour of paper about every screen.
const PAPERS = [C.paperSand, C.paperSage, C.paperTeal, C.paperPeriwinkle, C.paperMustard, C.paperLilac, C.paperTeal, C.paperSand, C.paperSage]
const STATION = 1650

const isBody = (s: Solid): boolean => s.kind === 'solid'

/** The colour of the paper at a place. */
function paperAt(w: World, x: number): number {
  const t = Math.max(0, (x - w.bounds.x0 - 500) / STATION), i = Math.floor(t)
  // It stays one colour for a while and then moves to the next.
  return mix(PAPERS[i % PAPERS.length]!, PAPERS[(i + 1) % PAPERS.length]!, smooth((t - i - 0.1) / 0.9))
}

/** A piece of outline that really touches air. Going from a to b, the ground is on the right. */
export interface Edge { ax: number; ay: number; bx: number; by: number; nx: number; ny: number; len: number; turn: number }

export class Terrain {
  readonly art: Studies
  private readonly p: FullPainter
  private made = ''
  private page: Mesh | null = null
  private mass: Mesh | null = null
  private strokes: Mesh | null = null
  private layers: { mesh: Mesh; depth: number; a: number }[] = []

  constructor(p: FullPainter) {
    this.p = p
    p.setGrain(paperGrain(512, 7))
    const ground = new Atlas(2048), distance = new Atlas(2048)
    this.art = drawStudies(ground, distance)
    ground.finish(p); distance.finish(p)
  }

  build(w: World): void {
    // A retry brings the same room back; only a different one is worth the work.
    const key = w.solids.map((s) => s.kind + s.pts.join()).join('|')
    if (key === this.made) return
    this.made = key
    const p = this.p, body = w.solids.filter(isBody), edges = body.flatMap((s) => open(s, body))
    for (const m of [this.page, this.mass, this.strokes, ...this.layers.map((l) => l.mesh)]) if (m) p.freeMesh(m)

    const page = new MeshBuilder(), { x0, x1 } = w.bounds, tone = (x: number): number => paperAt(w, x)
    for (let x = x0 - 3000; x < x1 + 3000; x += 150) page.flat([x, -9000, x + 150, -9000, x + 150, 9000, x, 9000], tone)
    this.page = p.mesh(page.data())
    const mass = new MeshBuilder()
    for (const s of body) for (const q of slabs(s.pts, 150)) mass.flat(q, (x) => mix(tone(x), C.ink, 0.32))
    this.mass = p.mesh(mass.data())
    this.strokes = p.mesh(strokes(this.art, w, edges, body))
    this.layers = ([[this.art.far, 0.1, 0.27, 21], [this.art.mid, 0.26, 0.32, 22], [this.art.near, 0.48, 0.42, 23]] as const)
      .map(([list, depth, a, seed], i) => ({ mesh: p.mesh(distance(list, i === 0 ? this.art.sky : [], this.art.strata, w, depth, seed, i)), depth, a }))
  }

  // One reused parameter object, so drawing leaves no garbage.
  private readonly look: Required<MeshLook> = { depth: 1, x: 0, y: 0, refY: 0, tint: 0xffffff, tintA: 1, time: 0 }
  private sheet(m: Mesh, depth: number, a: number, time: number): void {
    const l = this.look
    l.depth = depth; l.tintA = a; l.time = time
    this.p.drawSheet(m, l)
  }

  /**
   * flip: 0 the normal page, 1 bare white, -1 bare black.
   * held 0..1: time stands still while the player thinks. The distance fades and the corners darken, so only what matters is left.
   */
  back(flip: number, held: number): void {
    if (!this.page) return
    this.p.drawPaper(this.page, flip === 0 ? 0 : 1, flip < 0 ? C.ink : C.paper, 0.11 + 0.2 * held)
    if (flip === 0 && !settings.highContrast) for (const l of this.layers) this.sheet(l.mesh, l.depth, l.a * (1 - 0.65 * held), 0)
  }

  front(flip: number, held: number, t: number): void {
    if (!this.mass || !this.strokes) return
    this.p.drawPaper(this.mass, flip === 0 ? 0 : 1, flip < 0 ? C.paper : C.ink, 0.11 + 0.2 * held)
    if (flip === 0) this.sheet(this.strokes, 1, 1, t)
  }
}

// --- which edges are open ------------------------------------------------------------------

/** The part t0..t1 of the line a-b that lies inside a convex shape, or null. */
function inside(s: Solid, ax: number, ay: number, bx: number, by: number): [number, number] | null {
  let t0 = 0, t1 = 1
  const p = s.pts, n = p.length
  for (let i = 0; i < n; i += 2) {
    const x = p[i]!, y = p[i + 1]!, ex = p[(i + 2) % n]! - x, ey = p[(i + 3) % n]! - y
    const da = (ax - x) * ey - (ay - y) * ex, db = (bx - x) * ey - (by - y) * ex // positive is outside
    if (da > 0 && db > 0) return null
    if (da > 0) t0 = Math.max(t0, da / (da - db))
    else if (db > 0) t1 = Math.min(t1, da / (da - db))
  }
  return t1 - t0 > 1e-4 ? [t0, t1] : null
}

export function open(s: Solid, all: Solid[]): Edge[] {
  const p = s.pts, n = p.length, out: Edge[] = []
  for (let i = 0; i < n; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[(i + 2) % n]!, by = p[(i + 3) % n]!, l = Math.hypot(bx - ax, by - ay) || 1
    const nx = (by - ay) / l, ny = -(bx - ax) / l
    let free: [number, number][] = [[0, 1]]
    for (const o of all) {
      if (o === s) continue
      const c = inside(o, ax + nx * 1.5, ay + ny * 1.5, bx + nx * 1.5, by + ny * 1.5)
      if (c) free = free.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, c[0])], [Math.max(a, c[1]), b]]).filter(([a, b]) => b - a > 1e-4)
    }
    for (const [a, b] of free) if ((b - a) * l > 2) out.push({ ax: ax + (bx - ax) * a, ay: ay + (by - ay) * a, bx: ax + (bx - ax) * b, by: ay + (by - ay) * b, nx, ny, len: (b - a) * l, turn: Math.atan2(by - ay, bx - ax) })
  }
  return out
}

export const solidAt = (body: Solid[], x: number, y: number): boolean => body.some((s) => inside(s, x - 0.5, y, x + 0.5, y) !== null)
/** Is a whole rectangle round a point inside the ground? */
const buried = (body: Solid[], x: number, y: number, w: number, h: number): boolean =>
  solidAt(body, x - w / 2, y - h / 2) && solidAt(body, x + w / 2, y - h / 2) && solidAt(body, x - w / 2, y + h / 2) && solidAt(body, x + w / 2, y + h / 2) && solidAt(body, x, y)

/** Cuts a convex shape into upright strips, so that a colour can change along it. */
export function slabs(p: number[], width: number): number[][] {
  const xs = p.filter((_, i) => i % 2 === 0), x0 = Math.min(...xs), x1 = Math.max(...xs), out: number[][] = []
  const cut = (q: number[], at: number, left: boolean): number[] => {
    const r: number[] = [], n = q.length
    for (let i = 0; i < n; i += 2) {
      const ax = q[i]!, ay = q[i + 1]!, bx = q[(i + 2) % n]!, by = q[(i + 3) % n]!, a = left ? ax <= at : ax >= at, b = left ? bx <= at : bx >= at
      if (a) r.push(ax, ay)
      if (a !== b) r.push(at, ay + ((by - ay) * (at - ax)) / (bx - ax))
    }
    return r
  }
  for (let x = Math.floor(x0 / width) * width; x < x1; x += width) { const q = cut(cut(p, x, false), x + width, true); if (q.length >= 6) out.push(q) }
  return out
}

// --- the ground ----------------------------------------------------------------------------

function strokes(art: Studies, w: World, edges: Edge[], body: Solid[]): MeshData {
  const m = new SheetBuilder(), r = rng(4242), any = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!
  const span = (lo: number, hi: number): number => lo + (hi - lo) * r()
  /** Strokes one after another along an edge, `deep` units into the ground. */
  const along = (e: Edge, list: Sprite[], deep: number, tall: number, a: number, fill = 1, reach = 9): void => {
    const L = list[0]!.w, n = Math.max(1, Math.round(e.len / (L * 0.9))), step = e.len / n, c = (e.bx - e.ax) / e.len, s = (e.by - e.ay) / e.len
    for (let i = 0; i < n; i++) {
      if (r() > fill) continue
      const at = (i + 0.5) * step, k = (step + reach * 2) / L, d = deep + span(-0.8, 0.8)
      m.put(any(list), e.ax + c * at - s * d, e.ay + s * at + c * d, k, tall * span(0.88, 1.14), e.turn + span(-0.004, 0.004), a)
    }
  }
  const at = (e: Edge, t: number, deep = 0): [number, number] => [lerp(e.ax, e.bx, t) - e.nx * deep, lerp(e.ay, e.by, t) - e.ny * deep]
  const isTop = (e: Edge): boolean => e.ny < -0.4

  // Nothing drawn in the ground may lie on top of something else there, except hatching.
  const taken: number[] = []
  const free = (x: number, y: number, w: number, h: number): boolean => {
    for (let i = 0; i < taken.length; i += 4) if (Math.abs(taken[i]! - x) < (taken[i + 2]! + w) / 2 && Math.abs(taken[i + 1]! - y) < (taken[i + 3]! + h) / 2) return false
    return true
  }
  const claim = (pick: Sprite, x: number, y: number, k: number, a: number, turn = 0): boolean => {
    const w = pick.w * k * 0.94, h = pick.h * k * 0.94
    if (!buried(body, x, y, w + 16, h + 16) || !free(x, y, w + 30, h + 20)) return false
    m.put(pick, x, y, k, k, turn, a); taken.push(x, y, w, h)
    return true
  }
  // Roots and cracks come down from the surface first, then deeper down a few stones, notes, something lost long ago.
  for (const e of edges) if (isTop(e)) for (let d = span(40, 420); d < e.len - 30; d += span(260, 1100)) {
    const [x, y] = at(e, d / e.len, 3), s = r() < 0.6 ? any(art.roots) : any(art.cracks), k = span(0.6, 1.3)
    if (buried(body, x, y + s.h * k * 0.5, 40, s.h * k * 0.9)) { m.put(s, x, y, k, k * span(0.75, 1.1), 0, 0.92); taken.push(x, y + s.h * k * 0.5, s.w * k * 0.7, s.h * k) }
  }
  let find = Math.floor(r() * art.finds.length), note = 0, since = 0
  for (const e of edges) for (let d = 0; d < e.len; d += 110) for (let k = 0; k < (isTop(e) ? 4 : 2); k++) {
    const [x, y] = at(e, clamp01((d + span(0, 110)) / e.len), 92 + k * 100 + span(-30, 50)), roll = r(), a = 0.86 - k * 0.15
    since += 26
    // Each lost thing turns up once in a long while, or it is not a find.
    if (since > 1500 && isTop(e) && k < 3) { if (claim(art.finds[find % art.finds.length]!, x, y, span(0.8, 1.05), 0.9, span(-0.4, 0.4))) { find++; since = span(-700, 200) } }
    else if (roll < 0.13) claim(any(art.masonry), x, y, span(0.75, 1.2), a, span(-0.03, 0.03))
    else if (roll < 0.16) { if (claim(art.notes[note % art.notes.length]!, x, y, 0.95, 0.62, span(-0.06, 0.06))) note++ }
    else if (roll < 0.36 && buried(body, x, y, 250, 90)) m.put(any(art.strata), x, y, span(0.7, 1.1), 1, span(-0.03, 0.03), 0.5 - k * 0.08)
    else if (roll < 0.74 && buried(body, x, y, 180, 80)) m.put(any(art.deep), x, y, span(0.8, 1.1), 1, 0, 0.64 - k * 0.12)
  }
  // Shade along each edge, always slanting the same way: thick where it faces away from the light, sparse where it faces it.
  for (const e of edges) {
    if (isTop(e)) { along(e, art.hatch, 2, 1.1, 0.95, 1, 9); along(e, art.hatch, 5, 0.6, 0.8, 0.75, 5); continue }
    if (e.ny > 0.4) {
      const n = Math.max(1, Math.round(e.len / 170))
      for (let i = 0; i < n; i++) { const [x, y] = at(e, (i + 0.5) / n, 1); m.put(any(art.over), x, y, (e.len / n + 14) / 200, span(0.8, 1.1), e.turn + Math.PI, 1) }
      continue
    }
    const y0 = Math.min(e.ay, e.by), n = Math.max(1, Math.round(e.len / 170)), list = e.nx > 0 ? art.side : art.sideLit
    for (let i = 0; i < n; i++) { const [x, y] = at(e, e.ay < e.by ? (i + 0.5) / n : 1 - (i + 0.5) / n, 1); m.put(any(list), x, y, span(0.9, 1.25), (e.len / n + 6) / 200, 0, e.nx > 0 ? 1 : 0.8) }
    for (let y = y0 + span(120, 400); y < y0 + e.len - 100; y += span(380, 900)) m.put(any(art.cracks), e.ax - e.nx * 2, y, 0.8, span(0.5, 0.9), e.nx > 0 ? Math.PI / 2 : -Math.PI / 2, 0.85)
  }
  // What grows and lies on top. Nothing where something else has to be seen.
  const busy = (x: number, y: number, half: number): boolean => w.checkpoints.some((c) => Math.abs(c.x + 30 - x) < half + 60) || w.bells.some((b) => Math.abs(Math.abs(b.x - x) - 90) < half + 14 && Math.abs(b.y - y) < 300) ||
    w.solids.some((s) => (s.kind === 'crate' || s.kind === 'gate') && x > s.x0 - half - 8 && x < s.x1 + half + 8 && y > s.y0 - 20 && y < s.y1 + 20)
  for (const e of edges) {
    if (!isTop(e) || e.len < 36) continue
    for (let d = span(8, 40); d < e.len - 8; d += span(18, 84)) {
      const roll = r(), [x, y] = at(e, d / e.len), list = roll < 0.7 ? art.tufts : roll < 0.84 ? art.pebbles : art.weeds, s = any(list), k = span(0.65, 1.05) * (list === art.weeds ? 0.95 : 0.85), half = s.w * k * 0.35
      if (d < half || d > e.len - half || busy(x, y, half)) continue
      // Only grass is mirrored: on the rest it would put the light on the wrong side.
      m.put(s, x, y + 3, k * (list === art.tufts && r() < 0.5 ? -1 : 1), k, 0, 0.92, 0xffffff, list === art.pebbles ? 0 : s.h * k * 0.045)
    }
  }
  // Chalk where the light falls, then the contour itself, heaviest where one stands.
  for (const e of edges) if (e.ny < -0.4 || e.nx < -0.6) along(e, art.light, isTop(e) ? 8.5 : 7, isTop(e) ? 1 : 0.85, 0.96, 0.95, -4)
  for (const e of edges) along(e, art.bold, 0, isTop(e) ? 1.22 : 0.85, 1, 1, isTop(e) ? 16 : 11)
  for (const e of edges) if (e.len > 120) along(e, art.thin, isTop(e) ? -2.5 : -2, 0.7, 0.6, 0.45, 14)
  for (const s of w.solids) { if (s.kind === 'ledge') ledge(m, art, s, r); else if (s.kind === 'hazard') thorns(m, art, s, body, r) }
  return m.data()
}

/** A board on its own: an end, as many middles as fit, the other end. */
function ledge(m: SheetBuilder, art: Studies, s: Solid, r: Rand): void {
  const w = s.x1 - s.x0, inner = w - 60, n = Math.max(1, Math.round(inner / 60)), k = inner / n / 60
  m.put(art.plankL, s.x0, s.y0)
  for (let i = 0; i < n; i++) m.put(art.plankM[Math.floor(r() * art.plankM.length)]!, s.x0 + 30 + i * 60 * k, s.y0, k * 1.05, 1)
  m.put(art.plankR, s.x1, s.y0)
}

function thorns(m: SheetBuilder, art: Studies, s: Solid, body: Solid[], r: Rand): void {
  const p = s.pts, n = p.length, w = s.x1 - s.x0, h = s.y1 - s.y0
  const row = (ax: number, ay: number, bx: number, by: number, ux: number, uy: number, long: number): void => {
    const l = Math.hypot(bx - ax, by - ay), c = Math.max(1, Math.round(l / (long * 0.62)))
    for (let i = 0; i < c; i++) { const t = (i + 0.5) / c, k = (long / 60) * (0.92 + r() * 0.2); m.put(art.thorns[Math.floor(r() * art.thorns.length)]!, lerp(ax, bx, t) - ux * 3, lerp(ay, by, t) - uy * 3, k, k, Math.atan2(ux, -uy)) }
  }
  if (n > 8) {
    // The room already gives it a jagged side; the long straight one is where it grows from.
    let best = 0, at = 0
    for (let i = 0; i < n; i += 2) { const l = Math.hypot(p[(i + 2) % n]! - p[i]!, p[(i + 3) % n]! - p[i + 1]!); if (l > best) { best = l; at = i } }
    const ax = p[at]!, ay = p[at + 1]!, bx = p[(at + 2) % n]!, by = p[(at + 3) % n]!
    row(ax, ay, bx, by, -(by - ay) / best, (bx - ax) / best, Math.min(w, h) + 5)
    return
  }
  for (const e of open(s, body)) {
    if (e.len < 24) continue
    const deep = Math.min(44, Math.abs(e.nx) > 0.7 ? w * 0.8 : h * 0.95)
    row(e.ax - e.nx * deep, e.ay - e.ny * deep, e.bx - e.nx * deep, e.by - e.ny * deep, e.nx, e.ny, deep)
  }
}

// --- the distance --------------------------------------------------------------------------

/** Studies side by side with room between them, the way a page fills up over the years. */
function distance(list: Sprite[], sky: Sprite[], lines: Sprite[], w: World, depth: number, seed: number, row: number): MeshData {
  const m = new SheetBuilder(), r = rng(seed), from = w.bounds.x0 * depth - 1500, to = w.bounds.x1 * depth + 1500, foot = [40, 90, 170][row]!
  let last = -1
  for (let x = from; x < to;) {
    let i = Math.floor(r() * list.length)
    if (i === last) i = (i + 1) % list.length
    last = i
    const s = list[i]!, k = [1, 1, 1.05][row]! * (0.85 + r() * 0.3)
    x += s.w * k * 0.5
    m.put(s, x, foot + r() * 26, k, k)
    // Ground lines under it, so nothing hangs in the air where a pit shows its foot.
    for (let q = 0; q < 2; q++) m.put(lines[Math.floor(r() * lines.length)]!, x + (r() - 0.5) * 200, foot + 26 + q * 34, 0.9 + r() * 0.4, 1, 0, 0.8)
    x += s.w * k * 0.5 + [260, 420, 420][row]! * (0.5 + r())
  }
  if (sky.length) {
    m.put(sky[0]!, from + 1100, -430, 0.8, 0.8, 0, 0.9)
    for (let x = from; x < to; x += 330 + r() * 360) { if (Math.abs(x - from - 1100) < 260) continue; const s = sky[1 + Math.floor(r() * (sky.length - 1))]!; m.put(s, x, -330 - r() * 210, 0.7 + r() * 0.4, 0.8, 0, 0.8) }
  }
  return m.data()
}
