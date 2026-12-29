// Everything the story shows besides the world and the people in it. It is a story about sound, so sound is
// what can be seen: a strike sends short waves ahead of it, a noise travels as a thin ring, and the few great
// moments leave the figure that sand forms on a plate when it sings. No display in a corner: how the two are
// doing is shown on them.

import type { Painter, Sprite, View } from '../gfx/api.ts'
import { settings, type Action } from '../settings.ts'
import { Move, preview } from '../sim/balls.ts'
import { OPENING } from '../sim/world.ts'
import { other, type Ball, type BallId, type SimEvent, type World } from '../sim/types.ts'
import { define, num } from '../tuning.ts'
import { clamp, clamp01, creep, lerp, smooth } from './ease.ts'

export const Q = define('Quiet effects', {
  sparks: num(1, 0, 3, 0.1, 'Sparks'),
  rings: num(0.42, 0, 1, 0.02, 'Rings of sound'),
  aim: num(0.62, 0, 1, 0.02, 'Aiming line'),
  read: num(0.052, 0.02, 0.15, 0.002, 'Reading time a letter'),
})

// Sound is warm. What wants silence is cold, and nothing else in this world is.
const WHITE = 0xfff3dc, PALE = 0xffcf96, WARM = 0xffb45c, HOT = 0x62f0dc, NIGHT = 0x0c0710
const MOST = 260

interface Slash { x: number; y: number; a: number; r: number; w: number; t: number; dur: number; color: number }
interface Figure { x: number; y: number; size: number; t: number; dur: number; i: number; turn: number; color: number }
interface Ring { x: number; y: number; r0: number; r1: number; w: number; t: number; dur: number; color: number; k: number }

export class Quiet {
  private readonly P = new Float32Array(MOST * 9) // x, y, vx, vy, age, life, size, kind, drag
  private readonly tint = new Uint32Array(MOST)
  private at = 0
  private slashes: Slash[] = []
  private rings: Ring[] = []
  private figs: Figure[] = []
  /** Drawn at load by whoever draws the world. */
  figures: () => Sprite[] = () => []
  private trail: [number[], number[]] = [[], []]
  private t = 0
  private flash = 0
  private hurt = 0
  private dark = 0 // the black that fades in and out over everything
  private title = { text: '', under: '', t: 99 }
  private saying: number[] = [] // how visible each tale is
  private sign = { text: '', k: 0 }
  private wave = -1 // seconds since the great bell rang, or -1
  private wx = 0; private wy = 0
  private glow = 0
  private aimSeen: [number, number] = [0, 0]
  private paths = [0, 1].map(() => ({ pts: new Float32Array(160), n: 0, x: 0, y: 0, hit: -1, self: false, ghost: false, at: -1 }))
  private world: World | null = null

  clear(): void { this.slashes.length = this.rings.length = this.figs.length = 0; this.P.fill(0); this.trail[0].length = this.trail[1].length = 0; this.flash = this.hurt = 0; this.wave = -1; this.dark = 1 }

  private one(x: number, y: number, vx: number, vy: number, life: number, size: number, kind: number, color: number, drag = 3): void {
    const i = this.at * 9
    this.P.set([x, y, vx, vy, 0, life, size, kind, drag], i)
    this.tint[this.at] = color
    this.at = (this.at + 1) % MOST
  }
  private sparks(n: number, x: number, y: number, dx: number, dy: number, spread: number, v: number, color = WHITE, size = 3): void {
    const base = Math.atan2(dy, dx)
    for (let i = 0; i < n * Q.sparks; i++) { const a = base + (Math.random() - 0.5) * 2 * spread, s = v * (0.35 + Math.random() * 0.85); this.one(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.16 + Math.random() * 0.26, size * (0.5 + Math.random() * 0.8), 0, color, 5) }
  }
  private dust(n: number, x: number, y: number, nx: number, ny: number, v: number): void {
    for (let i = 0; i < n; i++) { const s = (Math.random() - 0.5) * 2; this.one(x + s * 14, y, -ny * s * v + nx * v * 0.2, nx * s * v + ny * v * (0.15 + Math.random() * 0.3), 0.5 + Math.random() * 0.6, 16 + Math.random() * 22, 1, 0xc98a6a, 3.4) }
  }
  private lights(n: number, x: number, y: number, r: number, color = WARM): void {
    for (let i = 0; i < n; i++) this.one(x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 60, -30 - Math.random() * 90, 1.2 + Math.random() * 1.6, 3 + Math.random() * 3, 2, color, 0.8)
  }
  private slash(x: number, y: number, dx: number, dy: number, r: number, w: number, dur: number, color = WHITE): void { this.slashes.push({ x, y, a: Math.atan2(dy, dx), r, w, t: 0, dur, color }); if (this.slashes.length > 16) this.slashes.shift() }
  private ring(x: number, y: number, r0: number, r1: number, w: number, dur: number, color: number, k: number): void { this.rings.push({ x, y, r0, r1, w, t: 0, dur, color, k }); if (this.rings.length > 24) this.rings.shift() }

  private figure(i: number, x: number, y: number, size: number, dur: number, color = WHITE): void { this.figs.push({ x, y, size, t: 0, dur, i, turn: Math.random() * 0.5 - 0.25, color }); if (this.figs.length > 8) this.figs.shift() }

  event(e: SimEvent, w: World): void {
    switch (e.type) {
      case 'launch': this.slash(e.x, e.y, e.dx, e.dy, 30 + 16 * e.power, 11, 0.17); this.sparks(5, e.x, e.y, e.dx, e.dy, 0.7, 520); break
      case 'clash':
        this.slash(e.x, e.y, e.dx, e.dy, 50, 16, 0.24); this.slash(e.x, e.y, -e.dx, -e.dy, 50, 16, 0.24)
        this.ring(e.x, e.y, 10, e.hits ? 260 : 150, e.hits ? 9 : 5, 0.42, WHITE, e.hits ? 1 : 0.6); this.sparks(e.hits ? 20 : 9, e.x, e.y, 0, -1, Math.PI, e.hits ? 900 : 560)
        if (e.hits) { this.flash = 0.3; this.figure(1, e.x, e.y, 330, 0.75); }
        break
      case 'hit':
        this.slash(e.x, e.y, e.dx, e.dy, 26 + 30 * e.size, 9 + 8 * e.size, 0.15)
        this.sparks(5 + Math.round(7 * e.size), e.x, e.y, e.dx, e.dy, 0.9, 420 + 500 * e.size)
        if (e.weak) { this.figure(0, e.x, e.y, 190, 0.6, PALE); this.sparks(8, e.x, e.y, e.dx, e.dy, 1.4, 700, WARM) }
        break
      case 'armor': this.sparks(7, e.x, e.y, -e.dx, -e.dy, 0.8, 560, WARM, 2.4); this.ring(e.x, e.y, 6, 44, 3, 0.16, PALE, 0.8); break
      case 'part': this.figure(1, e.x, e.y, 280, 0.8, PALE); this.sparks(18, e.x, e.y, e.dx, e.dy, 1.3, 820, WARM, 3.4); this.flash = Math.max(this.flash, 0.2); break
      case 'parry':
        if (e.perfect) { this.figure(2, e.x, e.y, 420, 0.9); this.ring(e.x, e.y, 14, 330, 6, 0.45, WHITE, 0.8); this.sparks(24, e.x, e.y, e.dx, e.dy, 1.1, 1150, WHITE, 3.6); this.flash = 0.6 } else { this.sparks(7, e.x, e.y, e.dx, e.dy, 0.9, 560); this.ring(e.x, e.y, 8, 64, 3, 0.2, PALE, 0.8) }
        break
      case 'kill': case 'sleep': this.lights(e.type === 'sleep' ? 14 : 6, e.x, e.y, 60); break
      case 'hurt': this.hurt = 1; this.seen[e.ball] = 4; this.ring(e.x, e.y, 10, 110, 7, 0.34, HOT, 1); this.sparks(10, e.x, e.y, e.dx, e.dy, 1.2, 620, HOT); break
      case 'down': this.dust(8, e.x, e.y, 0, -1, 120); break
      case 'heal': { const b = w.balls[e.ball]; this.seen[e.ball] = 3; this.figure(0, b.x, b.y, 130, 0.8, PALE); this.lights(5, b.x, b.y, 40); break }
      case 'wake': case 'checkpoint': this.lights(12, e.x, e.y - 40, 90); this.figure(0, e.x, e.y - 60, 210, 1.3, PALE); break
      case 'land': if (e.speed > 420) this.dust(Math.min(6, Math.round(e.speed / 260)), e.x, e.y, 0, -1, 90 + e.speed * 0.08); break
      case 'bounce': if (e.speed > 380) this.dust(3, e.x, e.y, e.nx, e.ny, 80 + e.speed * 0.06); break
      case 'crate': this.dust(8, e.x, e.y, 0, -1, 160); this.sparks(7, e.x, e.y, e.dx, e.dy, 1.2, 500, 0xc99a78, 4); break
      case 'move': if (e.name === 'shock') { this.dust(12, e.x, e.y, 0, -1, 420); this.ring(e.x, e.y, 14, 210, 6, 0.36, WHITE, 0.8) } else if (e.name !== 'stomp') this.ring(e.x, e.y, 8, 74, 3, 0.26, WHITE, 0.7); break
      case 'noise': this.ring(e.x, e.y, 20, e.reach, 2.2, 0.45 + e.reach / 1500, PALE, Q.rings * (0.35 + 0.65 * e.loud)); break
      case 'shotGone': this.sparks(4, e.x, e.y, e.dx, e.dy, 0.9, 300, HOT); break
      case 'fall': case 'respawn': this.dust(4, e.x, e.y, 0, -1, 90); break
      case 'tale': if (w.tales[e.tale]?.kind === 'place') this.title = { text: w.tales[e.tale]!.lines[0]!, under: w.tales[e.tale]!.lines[1] ?? '', t: -0.6 }; break
      case 'giant': if (e.act === 'waking') this.title = { text: 'Longshanks', under: 'the water-drawer', t: 0 }; break
      case 'firstSound': this.ring(w.balls[0].x, w.balls[0].y, 20, 1500, 5, 2.4, PALE, 0.8); this.lights(16, w.balls[0].x, w.balls[0].y - 30, 200, PALE); break
      case 'wakeUp': this.title = { text: 'The first bell', under: 'Four more are silent. To be continued', t: -2.6 }; this.wave = 0; this.wx = e.x; this.wy = e.y; this.flash = 0.8; for (let i = 0; i < 4; i++) this.figure(i, e.x, e.y, 900 + i * 420, 2.6 + i * 0.7, i % 2 ? PALE : WHITE); break
      case 'opening': this.dark = 1; break
      default:
    }
  }

  update(w: World, dt: number): void {
    if (w !== this.world) { this.world = w; this.saying = w.tales.map(() => 0); if (w.opening) this.title.t = 99 }
    this.t += dt
    this.flash = creep(this.flash, 0, dt * 5.5)
    this.hurt = creep(this.hurt, 0, dt * 2.2)
    this.dark = creep(this.dark, w.opening ? 1 : w.over ? smooth(0.15, 0.8, w.over.t) : 0, dt * (w.opening || w.over ? 4 : 0.75))
    this.title.t += dt
    if (this.wave >= 0) this.wave += dt
    this.glow = creep(this.glow, w.resting > 0 ? 1 : 0, dt * 4)
    const P = this.P
    for (let i = 0; i < P.length; i += 9) {
      if (P[i + 4]! >= P[i + 5]!) continue
      const k = Math.exp(-P[i + 8]! * dt)
      P[i + 4]! += dt; P[i + 2]! *= k; P[i + 3]! *= k; P[i]! += P[i + 2]! * dt; P[i + 1]! += P[i + 3]! * dt
    }
    for (const l of [this.slashes, this.rings, this.figs]) for (let i = l.length - 1; i >= 0; i--) if ((l[i]!.t += dt) > l[i]!.dur) l.splice(i, 1)
    for (const b of w.balls) this.seen[b.id] = Math.max(b.hp < b.maxHp && (w.resting > 0 || b.restT > 0.35 || b.hp === 1) ? 0.4 : 0, this.seen[b.id]! - dt)
    for (const b of w.balls) {
      const q = this.trail[b.id], fast = b.mode !== 'free' && w.freeze <= 0
      if (fast) q.unshift(b.x, b.y)
      if (q.length > (fast ? 26 : Math.max(0, q.length - 4))) q.length = fast ? 26 : Math.max(0, q.length - 4)
      const can = !b.down && !w.over && !w.opening && (!!w.whirl || (b.mode !== 'seek' && b.charges > 0)), on = can && (w.held.on || settings.preview === 'always' || (settings.preview === 'slow' && b.restT > 0.1))
      this.aimSeen[b.id] = creep(this.aimSeen[b.id], on ? 1 : 0, dt * (on ? 5 : 14))
    }
    for (let i = 0; i < w.tales.length; i++) { const t = w.tales[i]!; this.saying[i] = creep(this.saying[i]!, t.near && t.kind !== 'place' ? 1 : 0, dt * (t.near ? 1.6 : 2.4)) }
    const s = w.held.on || w.opening ? undefined : w.signs.find((g) => w.balls.some((b) => b.x > g.x && b.x < g.x + g.w && b.y > g.y && b.y < g.y + g.h))
    const says = s ? (Move.rule === 'volley' && s.volley) || s.text : ''
    if (s && says !== this.sign.text && this.sign.k <= 0.02) this.sign.text = says
    this.sign.k = creep(this.sign.k, s && says === this.sign.text && settings.prompts ? 1 : 0, dt * 2.4)
  }

  /** Under the actors: where a strike would send the partner, trails, rings of sound. */
  under(p: Painter, w: World, a: number, _v: View): void {
    for (const r of this.rings) { const f = r.t / r.dur, e = 1 - (1 - f) ** 3; p.ring(r.x, r.y, lerp(r.r0, r.r1, e), Math.max(0.6, r.w * (1 - f)), r.color, r.k * (1 - f) ** 1.3) }
    for (const b of w.balls) this.aim(p, w, a, b.id)
    for (const b of w.balls) {
      const q = this.trail[b.id], c = b.id === 0 ? NIGHT : WHITE
      for (let i = 0; i + 3 < q.length; i += 2) { const f = 1 - i / q.length, x = i === 0 ? lerp(b.px, b.x, a) : q[i]!, y = i === 0 ? lerp(b.py, b.y, a) : q[i + 1]!; if (b.id === 0) p.line(x, y, q[i + 2]!, q[i + 3]!, 40 * f, PALE, 0.13 * f); p.line(x, y, q[i + 2]!, q[i + 3]!, 34 * f, c, (b.id === 0 ? 0.62 : 0.4) * f) }
    }
    if (this.glow > 0.01) {
      const [i, c] = w.balls, x = (i.x + c.x) / 2, y = (i.y + c.y) / 2, r = 150 - 84 * w.resting
      p.glow(x, y, r * 1.5, WARM, 0.2 * this.glow)
      for (let k = 0; k < 3; k++) p.arc(x, y, r - k * 9, 1.8, this.t * (0.7 + k * 0.3) + k * 2, this.t * (0.7 + k * 0.3) + k * 2 + 1.4 + w.resting * 2, WARM, 0.75 * this.glow)
    }
  }

  private aim(p: Painter, w: World, a: number, id: BallId): void {
    const me = w.balls[id], k = this.aimSeen[id]! * Q.aim * (w.held.on ? 1.5 : 1)
    if (k < 0.02 || (w.held.on && w.held.orders[0].strike && w.held.orders[1].strike)) return
    const o = this.paths[id]!, moves = me.restT < 0.1 || w.balls[other(id)].restT < 0.1, turn = Math.floor(this.t * (moves || w.held.on ? 40 : 10))
    if (o.at !== turn) { const q = preview(w, id); o.n = Math.min(q.n, 80); for (let i = 0; i < o.n * 2; i++) o.pts[i] = q.pts[i]!; o.hit = q.hit; o.self = q.self; o.ghost = q.ghost; const t = q.self ? me : w.balls[other(id)]; o.x = t.x; o.y = t.y; o.at = turn }
    const t: Ball = o.self ? me : w.balls[other(id)], mx = lerp(t.px, t.x, a) - o.x, my = lerp(t.py, t.y, a) - o.y
    let run = 0, next = 44
    for (let i = 1; i < o.n; i++) {
      const x0 = o.pts[i * 2 - 2]! + mx, y0 = o.pts[i * 2 - 1]! + my, x1 = o.pts[i * 2]! + mx, y1 = o.pts[i * 2 + 1]! + my, d = Math.hypot(x1 - x0, y1 - y0)
      while (next <= run + d && d > 0) {
        const f = (next - run) / d, x = lerp(x0, x1, f), y = lerp(y0, y1, f), al = k * (1 - 0.72 * (i / o.n)) * (o.ghost ? 0.5 : 1)
        // Ink's strike as dark pearls with a pale edge, Chalk's as pale dashes.
        if (id === 0) { p.circle(x, y, 4.6, PALE, al * 0.8); p.circle(x, y, 3.1, NIGHT, al) } else { const u = (x1 - x0) / d, q = (y1 - y0) / d; p.line(x - u * 7, y - q * 7, x + u * 7, y + q * 7, 3.6, WHITE, al) }
        next += id === 0 ? 24 : 30
      }
      run += d
    }
    if (o.hit >= 0) for (const e of w.enemies) if (e.id === o.hit) p.ring(lerp(e.px, e.x, a), lerp(e.py, e.y, a), e.r + 14, 2.4, id === 0 ? PALE : WHITE, k)
  }

  over(p: Painter, w: World, _a: number, _v: View): void {
    const P = this.P
    for (let i = 0, n = 0; i < P.length; i += 9, n++) {
      const f = P[i + 4]! / P[i + 5]!
      if (!(f < 1)) continue
      const x = P[i]!, y = P[i + 1]!, z = P[i + 6]!, c = this.tint[n]!
      if (P[i + 7] === 0) { const l = 0.032; p.line(x, y, x - P[i + 2]! * l, y - P[i + 3]! * l, z * (1 - f), c, 1 - f * f, 0.4) }
      else if (P[i + 7] === 1) p.glow(x, y, z * (1 + f * 1.4), c, 0.2 * (1 - f))
      else { p.glow(x, y, z * 6, c, 0.4 * Math.sin(Math.PI * f)); p.circle(x, y, z * 0.55, 0xfff6e0, Math.sin(Math.PI * f)) }
    }
    // Three short waves running ahead of the blow, the way a child draws a loud noise.
    for (const s of this.slashes) for (let k = 0; k < 3; k++) {
      const f = clamp01(s.t / s.dur - k * 0.12), r = s.r * 0.7 + k * 11 + 46 * f * (s.r / 40), o = (1 - s.t / s.dur) * (1 - k * 0.24)
      p.arc(s.x - Math.cos(s.a) * s.r * 0.35, s.y - Math.sin(s.a) * s.r * 0.35, r, s.w * 0.36 * (1 - k * 0.2), s.a - 0.62 + k * 0.05, s.a + 0.62 - k * 0.05, s.color, o)
    }
    const figs = this.figures()
    if (figs.length) for (const g of this.figs) { const f = g.t / g.dur, e = 1 - (1 - f) ** 3, z = (g.size / 200) * (0.45 + 0.55 * e); p.sprite(figs[g.i]!, g.x, g.y, z, z, g.turn * (1 + f), (1 - f) ** 1.4 * settings.flash * 0.95 + (1 - f) * 0.04, g.color) }
    for (const b of w.balls) this.state(p, w, b)
    if (this.wave >= 0 && this.wave < 5) { const f = this.wave / 5, r = 9500 * f * f + 300 * f; p.ring(this.wx, this.wy, r, 140 * (1 - f) + 10, WARM, 0.32 * (1 - f)); p.ring(this.wx, this.wy, r, 14, 0xfff6e0, 0.8 * (1 - f)) }
    if (w.held.on) for (const b of w.balls) { const o = w.held.orders[b.id]; if (o.jump) p.line(b.x, b.y - 46, b.x, b.y - 92, 5, WHITE, 0.9, 1); if (o.strike) { const q = w.balls[other(b.id)], d = Math.hypot(q.x - b.x, q.y - b.y) || 1, ux = (q.x - b.x) / d, uy = (q.y - b.y) / d; p.line(b.x + ux * 36, b.y + uy * 36, q.x - ux * 36, q.y - uy * 36, 5, WHITE, 0.85, 1.5) } }
  }

  /** Health as a broken ring close round the ball, only while it matters, and what has been gathered as small lights. */
  private readonly seen = [0, 0]
  private state(p: Painter, w: World, b: Ball): void {
    const k = clamp01(this.seen[b.id]! * 2.5), n = b.maxHp, gap = 0.2, each = (Math.PI * 2) / n
    if (k > 0.02 && !b.down) for (let i = 0; i < n; i++) { const from = -Math.PI / 2 + i * each + gap / 2, on = i < b.hp; p.arc(b.x, b.y, 41, on ? 3.6 : 2, from, from + each - gap, on ? WHITE : NIGHT, k * (on ? 0.95 : 0.6)) }
    // One light for each health it could give back. They circle whoever needs it most.
    const [i, c] = w.balls, needs = i.hp / i.maxHp <= c.hp / c.maxHp ? i : c, lights = Math.floor(w.resonance / 0.33 + 0.02)
    if (needs !== b || b.down || lights === 0) return
    for (let j = 0; j < lights; j++) { const a = this.t * 1.7 + (j / lights) * Math.PI * 2, x = b.x + Math.cos(a) * 54, y = b.y + Math.sin(a) * 20 - 4; p.glow(x, y, 20, WARM, 0.5); p.circle(x, y, 3.2, 0xfff6e0) }
  }

  // --- the screen ------------------------------------------------------------------------------

  draw(p: Painter, w: World, _a: number, _v: View, keyName: (a: Action) => string): void {
    const W = p.width, H = p.height
    if (this.hurt > 0.01) for (const s of [0, 1]) p.glow(s * W, H / 2, H * 0.75, HOT, 0.16 * this.hurt * settings.flash)
    if (this.flash > 0.01) p.box(W / 2, H / 2, W, H, WHITE, this.flash * 0.34 * settings.flash)
    if (w.held.on) { p.box(W / 2, 34, W, 1.5, WHITE, 0.35); p.box(W / 2, H - 34, W, 1.5, WHITE, 0.35) }
    this.words(p, w, W, H)
    if (this.sign.k > 0.01) this.prompt(p, W, H, keyName)
    if (this.dark > 0.004) p.box(W / 2, H / 2, W, H, 0x060308, this.dark)
    if (w.opening) this.opening(p, w.opening.t, W, H)
  }

  /** Letters set apart, as on an old inscription. */
  private spaced(p: Painter, s: string, x: number, y: number, size: number, gap: number, color: number, a: number): number {
    let w = 0
    for (const c of s) w += p.measure(c, size, 'old') + gap
    let at = x - (w - gap) / 2
    for (const c of s) { p.text(c, at, y, size, color, a, { font: 'old' }); at += p.measure(c, size, 'old') + gap }
    return w - gap
  }

  private words(p: Painter, w: World, W: number, H: number): void {
    const t = this.title.t
    if (t > 0 && t < 5.4 && this.title.text) {
      // The letters tremble as if the name had been rung, and settle.
      const a = smooth(0, 0.9, t) * (1 - smooth(3.8, 5.4, t)), y = H * 0.3, size = 74, str = this.title.text
      let x = W / 2 - p.measure(str, size, 'old') / 2
      for (let i = 0; i < str.length; i++) { p.text(str[i]!, x, y + Math.sin(t * 17 - i * 0.9) * 9 * Math.exp(-t * 1.5), size, WHITE, a, { font: 'old', outline: 6, outlineColor: NIGHT }); x += p.measure(str[i]!, size, 'old') }
      if (this.title.under) p.text(this.title.under, W / 2, y + 58, 28, PALE, a * smooth(0.7, 1.6, t), { font: 'old', align: 'center', outline: 4, outlineColor: NIGHT })
    }
    for (let i = 0; i < w.tales.length; i++) {
      const k = this.saying[i] ?? 0, l = w.tales[i]!
      if (k < 0.02 || l.kind === 'place') continue
      const y = 132
      if (l.kind === 'carved') { l.lines.forEach((s, j) => p.text(s, W / 2, y + j * 40, 29, 0xffe8c4, clamp01(k * 1.6 - j * 0.45), { font: 'old', align: 'center', outline: 5, outlineColor: NIGHT })); continue }
      let left = l.t, j = 0
      while (j < l.lines.length - 1 && left > l.lines[j]!.length * Q.read + 1.7) { left -= l.lines[j]!.length * Q.read + 1.7; j++ }
      const s = l.lines[j]!, n = Math.ceil(clamp(left / (s.length * Q.read * 0.6), 0, 1) * s.length)
      this.spaced(p, l.who.toUpperCase(), W / 2, y - 34, 17, 5, WARM, k)
      p.text(s.slice(0, n), W / 2 - p.measure(s, 31, 'old') / 2, y + 4, 31, WHITE, k, { font: 'old', outline: 5, outlineColor: NIGHT })
    }
  }

  private prompt(p: Painter, W: number, H: number, keyName: (a: Action) => string): void {
    const a = this.sign.k * 0.95, size = 24, lines = this.sign.text.split('|')
    lines.forEach((line, i) => {
      const parts = line.split(/(\{\w+\})/).filter(Boolean), wide = parts.map((s) => s[0] === '{' ? Math.max(30, p.measure(keyName(s.slice(1, -1) as Action), 19, 'old') + 20) : p.measure(s, size, 'old'))
      let x = W / 2 - wide.reduce((m, n) => m + n, 0) / 2
      const y = H - 92 + (i - (lines.length - 1)) * 42
      parts.forEach((s, j) => {
        const w = wide[j]!
        if (s[0] === '{') { const act = s.slice(1, -1), ink = act.startsWith('ink'); p.box(x + w / 2, y, w, 30, WHITE, a, 0, 4); if (ink || !act.startsWith('chalk')) p.box(x + w / 2, y, w - 3.4, 26.6, NIGHT, a, 0, 3); p.text(keyName(act as Action), x + w / 2, y, 19, ink || !act.startsWith('chalk') ? WHITE : NIGHT, a, { font: 'old', align: 'center' }) }
        else p.text(s, x, y, size, WHITE, a, { font: 'old', outline: 4, outlineColor: NIGHT })
        x += w
      })
    })
  }

  private opening(p: Painter, t: number, W: number, H: number): void {
    const L = ['Vesper had a bell.', 'It rang for everyone.', 'Then someone asked it to stop.'], each = (OPENING - 0.8) / L.length
    L.forEach((s, i) => { const u = t - 0.6 - i * each, a = smooth(0, 0.9, u) * (1 - smooth(each - 0.8, each, u)); if (a > 0) p.text(s, W / 2, H / 2, 40, 0xffeed2, a, { font: 'old', align: 'center' }) })
  }
}
