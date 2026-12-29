// What a hit, a launch or a fall draws on the page. Reads events, never the other way round.
//
// Ink throws wet black, Chalk throws white powder, the beasts come apart into red crayon. Everything
// is a few quick drawings and then gone, except the marks on the ground and the walls: they stay.
// Most of it lies under the balls and the beasts; the little on top is small and very short.

import type { Painter, Sprite, View } from '../gfx/api.ts'
import { C } from '../palette.ts'
import { settings } from '../settings.ts'
import { Moves } from '../sim/moves.ts'
import { other, type Ball, type BallId, type SimEvent, type World } from '../sim/types.ts'
import { define, flag, num } from '../tuning.ts'
import { Aim } from './aim.ts'
import { Bits, CRUMB, DASH, MAX_BITS, PIECE, PLANK, PLUS, PUFF, SCRAP } from './bits.ts'
import { Decals, MAX_DECALS, surface } from './decals.ts'
import { between, clamp, clamp01, creep, lerp, mix, rnd, rnds, smooth } from './ease.ts'
import { Marks, POP, RAYS, STEPS, WIPE } from './marks.ts'
import { strokes, type Strokes } from './strokes.ts'
import { Trail } from './trails.ts'
import { Words } from './words.ts'

export const Fx = define('Effects', {
  amount: num(1, 0, 2, 0.05, 'Amount of drops and pieces'),
  most: num(600, 50, MAX_BITS, 50, 'Most of them at once', 'The oldest go first'),
  size: num(1, 0.4, 2, 0.05, 'Size of impacts'),
  drawings: num(14, 6, 60, 1, 'Drawings a second', 'How often a splash is drawn anew. Low looks hand-drawn, high looks smooth'),
  dust: num(0.9, 0, 1, 0.05, 'Dust strength'),
  trail: num(0.42, 0, 1.2, 0.02, 'Trail stays for', 'Seconds until a stroke has dried up'),
  trailWide: num(1.12, 0.2, 2, 0.02, 'Trail width'),
  marks: num(220, 0, MAX_DECALS, 10, 'Marks that stay', 'On ground and walls. When there is no room for more, the oldest goes'),
  marksDark: num(0.85, 0.1, 1, 0.05, 'Strength of the marks'),
  page: flag(true, 'Splashes on the page', 'Big hits in the air leave a pale blot on the paper behind'),
  debris: num(7, 0.5, 20, 0.5, 'Pieces lie for', 'Seconds'),
  numbers: num(1, 0.5, 2, 0.05, 'Size of damage numbers'),
  impact: num(3, 0, 6, 0.5, 'Impact frame', 'Length in 1/60 s of the black and white drawing on the very biggest hits'),
  impactGap: num(1.1, 1, 5, 0.1, 'Time between impact frames'),
  fringe: num(1, 0, 2, 0.05, 'Strokes at the edge', 'They close in during slow motion and when it is over'),
  aim: num(0.85, 0.1, 1, 0.05, 'Aiming line strength'),
})

/** Set to make the scene draw the stark black and white frame. */
interface Stage { impact: { t: number; x: number; y: number; dx: number; dy: number } }

const INK = 0, CHALK = 1, RED = 2
const POWDER = mix(C.chalk, C.chalkShade, 0.35)
const PAPERS = [C.paperSand, C.paperSage, C.paperTeal, C.paperPeriwinkle, C.paperMustard, C.paperLilac, C.chalk, C.chalk] as const
/** What Ink and Chalk draw with, and the opposite. */
const tone = (m: number): number => (m === INK ? C.ink : m === CHALK ? C.chalk : C.enemy)
/** Beasts are mostly body red with some shade; the target dummy is only ink and straw. */
const BEAST = [C.enemy, C.enemy, C.danger, C.enemyDark, C.enemyDark, C.ink] as const
const STRAW = [C.crate, C.crate, C.ink, C.chalkShade] as const
const PLATES = [C.armor, C.armor, C.enemy, C.enemyDark, C.ink] as const

export class Effects {
  readonly bits = new Bits()
  readonly marks = new Marks()
  readonly decals = new Decals()
  readonly words = new Words()
  private aim = new Aim()
  private trails: [Trail, Trail] = [new Trail(), new Trail()]
  private stage: Stage
  private s: Strokes | null = null
  private t = 0 // real seconds
  private rolled = [0, 0] // way since the last puff
  private gone = [0, 0] // way since the launch
  private charge = 0 // way of charging beasts since the last puff
  private shotT = 0
  private corpseT = 0
  private popped = new Int32Array(4).fill(-1) // the last few corpses that went out
  private slowT = 0
  private overT = 0
  private heldT = 0 // how far the construction lines have been drawn
  private bigAt = -9 // when the last impact frame was
  private flashes = [-9, -9, -9] // when the last three were
  private lastKill = { x: NaN, y: 0 }
  private room = [0, 0, 0, 0] // enough to notice that this is a different room
  private solids: World['solids'] = []

  constructor(stage: Stage) {
    this.stage = stage
    this.bits.onLand = (x, y, m, size, color) => {
      if (!this.s || rnd() > 0.7) return
      const z = size * between(0.13, 0.3)
      if (m === RED) this.decals.add(this.s.stain, this.solids, x, y, 24, z, z, color, 0.5)
      else this.decals.add(this.s.burst[m]!, this.solids, x, y, 24, z, z * 0.62, color, 0.75 * Fx.marksDark)
    }
    this.clear()
  }

  /** Paints the strokes. Call it while loading: the pages go to the graphics card with the first drawing. */
  build(p: Painter): void { this.s = strokes(p) }

  /** Forgets everything in flight. The marks stay as long as it is the same room, so a retry shows what happened before. */
  clear(): void {
    this.bits.clear(); this.marks.clear(); this.words.clear(); this.aim.clear()
    for (const t of this.trails) t.clear()
    this.slowT = this.overT = this.heldT = 0
    this.lastKill.x = NaN
    this.popped.fill(-1)
  }

  // --- helpers ---------------------------------------------------------------------------

  /** How many, scaled by the slider; the fraction left over is a chance. */
  private many(n: number): number { const k = n * Fx.amount, f = Math.floor(k); return f + (rnd() < k - f ? 1 : 0) }

  /** Chalk dust running off along a surface, or all round when it has no direction. */
  private puffs(n: number, x: number, y: number, nx: number, ny: number, speed: number, size: number, color: number = POWDER): void {
    const flat = nx || ny
    for (let i = this.many(n); i > 0; i--) {
      const a = rnds(), away = rnd(), z = size * between(0.6, 1.25)
      const vx = flat ? -ny * a * speed + nx * away * speed * 0.35 : rnds() * speed, vy = flat ? nx * a * speed + ny * away * speed * 0.35 : rnds() * speed
      this.bits.add(PUFF, CHALK, x + (flat ? -ny * a * 14 + nx * z * 9 : 0), y + (flat ? nx * a * 14 + ny * z * 9 : 0), vx, vy, between(0.24, 0.5), z, color, 6, -50)
    }
  }

  /** Drops of ink or crumbs of chalk, thrown. They leave dots where they land. */
  private crumbs(n: number, m: number, x: number, y: number, dx: number, dy: number, spread: number, slow: number, fast: number, size: number, color = tone(m)): void {
    const base = Math.atan2(dy, dx)
    for (let i = this.many(n); i > 0; i--) {
      const a = base + rnds() * spread, v = between(slow, fast) * (0.4 + 0.6 * rnd())
      this.bits.add(CRUMB, m, x + Math.cos(a) * 8, y + Math.sin(a) * 8, Math.cos(a) * v, Math.sin(a) * v, between(0.4, 1), size * between(0.45, 1.25), color, m === INK ? 0.8 : 2, m === INK ? 1700 : 1100, rnd() * 6, rnds() * 14)
    }
  }

  /** Short flicks along the way something flies. */
  private flicks(n: number, m: number, x: number, y: number, dx: number, dy: number, spread: number, slow: number, fast: number, size: number, color = tone(m), over = false): void {
    const base = Math.atan2(dy, dx)
    for (let i = this.many(n); i > 0; i--) {
      const a = base + rnds() * spread, v = between(slow, fast), c = Math.cos(a), q = Math.sin(a)
      this.bits.add(DASH, m & 1, x + c * 22, y + q * 22, c * v, q * v, between(0.13, 0.26), size * between(0.7, 1.3), color, 3.5, 0, 0, 0, over)
    }
  }

  /** Pieces that tumble, bounce and stay lying for a while. */
  private pieces(kind: number, n: number, x: number, y: number, r: number, dx: number, dy: number, push: number, burst: number, size: number, colors: readonly number[]): void {
    for (let i = this.many(n); i > 0; i--) {
      const a = rnd() * Math.PI * 2, o = Math.sqrt(rnd()) * r, v = burst * between(0.3, 1), c = Math.cos(a), q = Math.sin(a)
      this.bits.add(kind, RED, x + c * o, y + q * o, c * v + dx * push * between(0.3, 1.15), q * v + dy * push * between(0.3, 1.15) - between(60, 330), Fx.debris * between(0.7, 1.2), size * between(0.6, 1.3), colors[Math.floor(rnd() * colors.length)]!, 0.35, 1900, a, rnds() * 16)
    }
  }

  /** One mark that is there for a moment. */
  private mark(how: number, set: Sprite[], x: number, y: number, dx: number, dy: number, s0: number, s1: number, dur: number, tint: number, wait = 0, over = false): number {
    return this.marks.add(how, set, x, y, Math.atan2(dy, dx), s0 * Fx.size, s1 * Fx.size, dur, tint, wait, over)
  }

  /** What a blast does to the ground close to it: powder running off to both sides. */
  private ground(w: World, x: number, y: number, reach: number, force: number): void {
    const g = surface(w.solids, x, y, reach)
    if (g.at < 0) return
    const nx = g.nx, ny = g.ny, gx = g.x, gy = g.y, f = force * (1 - 0.5 * Math.hypot(gx - x, gy - y) / reach)
    for (let i = this.many(13 * f); i > 0; i--) {
      const side = i & 1 ? 1 : -1, run = between(120, 820) * f * side, up = between(20, 170) * f, z = between(0.35, 0.8) * (0.6 + 0.5 * f)
      this.bits.add(PUFF, CHALK, gx - ny * side * 14 + nx * z * 12, gy + nx * side * 14 + ny * z * 12, -ny * run + nx * up, nx * run + ny * up, between(0.28, 0.6), z, POWDER, 4.2, -30)
    }
  }

  private stain(w: World, set: Sprite[], x: number, y: number, reach: number, size: number, tint: number, alpha: number): void {
    this.decals.add(set, w.solids, x, y, reach, size * between(0.85, 1.15), size * between(0.85, 1.1), tint, alpha * Fx.marksDark)
  }

  /** Forgets the oldest of the last three: never more than three bright flashes in any one second. */
  private flash(): boolean {
    if (settings.flash <= 0 || this.t - this.flashes[0]! < 1) return false
    this.flashes[0] = this.flashes[1]!; this.flashes[1] = this.flashes[2]!; this.flashes[2] = this.t
    return true
  }

  /** The black and white frame. Keeps its distance to the last one. */
  private stark(x: number, y: number, dx: number, dy: number, weight: number): void {
    const frames = clamp(Fx.impact * weight, 0, 4) * settings.flash
    if (frames < 0.8 || this.t - this.bigAt < Fx.impactGap || !this.flash()) return
    this.bigAt = this.t
    const i = this.stage.impact
    i.t = frames / 60; i.x = x; i.y = y; i.dx = dx; i.dy = dy
  }

  // --- events ----------------------------------------------------------------------------

  event(e: SimEvent, w: World): void {
    const s = this.s
    if (!s) return
    this.solids = w.solids
    switch (e.type) {
      case 'jump': this.puffs(6, e.x, e.y, 0, -1, 210, 0.45); break

      case 'land': {
        const f = clamp01((e.speed - 160) / 1100), b = w.balls[e.ball]
        if (e.speed < 170) break
        this.puffs(4 + 9 * f, e.x, e.y, 0, -1, 150 + 360 * f, 0.4 + 0.35 * f)
        if (Math.abs(b.vx) > 380) this.skid(w, e.ball, e.x, e.y, Math.min(1, Math.abs(b.vx) / 1300))
        else if (f > 0.45) this.stain(w, s.mark[e.ball]!, e.x, e.y, 16, 0.24 + 0.2 * f, tone(e.ball), 0.5)
        break
      }

      case 'bounce': {
        const f = clamp01((e.speed - 150) / 1500)
        if (e.speed < 150) break
        this.puffs(3 + 7 * f, e.x, e.y, e.nx, e.ny, 170 + 420 * f, 0.4 + 0.35 * f)
        if (!e.hot) break
        // It prints itself on the wall.
        const m = e.ball
        this.stain(w, s.mark[m]!, e.x, e.y, 16, 0.38 + 0.6 * f, tone(m), 0.85)
        this.marks.squash(this.mark(POP, s.burst[m]!, e.x, e.y, -e.ny, e.nx, 0.4 + 0.3 * f, 0.6 + 0.6 * f, 0.16 + 0.06 * f, tone(m)), 0.55)
        this.crumbs(4 + 8 * f, m, e.x, e.y, e.nx, e.ny, 1.2, 200, 520 + 500 * f, 0.8)
        break
      }

      case 'seek': {
        const l = Math.hypot(e.tx - e.x, e.ty - e.y) || 1, dx = (e.tx - e.x) / l, dy = (e.ty - e.y) / l
        this.mark(POP, s.burst[e.ball]!, e.x, e.y, -dx, -dy, 0.3, 0.52, 0.15, tone(e.ball))
        this.flicks(5, e.ball, e.x, e.y, -dx, -dy, 0.7, 200, 620, 0.9)
        this.puffs(4, e.x, e.y, 0, 0, 130, 0.45)
        break
      }

      case 'launch': this.launch(w, s, e); break
      case 'clash': this.clash(w, s, e); break
      case 'move': this.move(w, s, e); break

      case 'blocked':
        this.puffs(7, e.x, e.y, 0, 0, 220, 0.6)
        this.mark(POP, s.burst[e.ball]!, e.x, e.y, 1, 0, 0.3, 0.5, 0.15, tone(e.ball))
        this.no(w, s, e.ball)
        break
      case 'denied': this.no(w, s, e.ball); break
      case 'recharge': {
        const b = w.balls[e.ball]
        // A ball that is flying gets its strike back all the time; a circle round it then would only be noise.
        if (b.mode === 'free') this.marks.ride(this.mark(POP, s.ring[e.ball]!, b.x, b.y, 1, 0, 0.62, 0.34, 0.2, tone(e.ball)), e.ball, w)
        break
      }

      case 'hit': {
        const f = e.size, m = e.by === -1 ? INK : e.by, c = e.by === -1 ? C.parry : tone(m), stuff = e.kind === 'dummy' ? STRAW : e.kind === 'shell' ? PLATES : BEAST
        this.mark(POP, e.weak ? s.redStar : s.star[m]!, e.x, e.y, e.dx, e.dy, 0.42 + 0.35 * f, 0.62 + 0.55 * f, 0.19 + 0.05 * f, e.weak ? C.weak : c)
        this.mark(POP, s.scribble, e.x + e.dx * 14, e.y + e.dy * 14, e.dx, e.dy, 0.4 + 0.3 * f, 0.55 + 0.45 * f, 0.15 + 0.05 * f, e.kind === 'dummy' ? C.crate : C.enemy)
        this.flicks(4 + 6 * f, m, e.x, e.y, e.dx, e.dy, 0.6, 700, 1300 + 800 * f, 0.9 + 0.6 * f, e.weak ? C.weak : c, true)
        this.crumbs(3 + 7 * f, m, e.x, e.y, e.dx, e.dy, 0.9, 300, 800 + 500 * f, 0.9, c)
        this.pieces(PIECE, 2 + 5 * f, e.x, e.y, 8, e.dx, e.dy, 330 + 260 * f, 170, 0.62 + 0.12 * f, stuff)
        this.number(w, e)
        break
      }

      case 'armor':
        // Nothing gives: grey flicks that go straight back.
        this.mark(POP, s.star[CHALK]!, e.x, e.y, 1, 0, 0.3, 0.5, 0.15, C.armor, 0, true)
        this.flicks(8, CHALK, e.x, e.y, -e.dx, -e.dy - 0.25, 0.95, 500, 1300, 0.8, C.armor, true)
        this.crumbs(5, CHALK, e.x, e.y, -e.dx, -e.dy, 0.9, 200, 700, 0.8, C.armor)
        break

      case 'kill': this.kill(w, s, e); break

      case 'stagger': this.flicks(6, CHALK, e.x, e.y - 20, 0, -1, 1.7, 220, 520, 0.8, C.weak); break

      case 'attack':
        if (e.kind === 'spitter') {
          this.mark(WIPE, s.spray[INK]!, e.x + e.dx * 26, e.y + e.dy * 26, e.dx, e.dy, 0.26, 0.42, 0.16, C.enemy)
          this.puffs(3, e.x + e.dx * 30, e.y + e.dy * 30, 0, 0, 120, 0.4)
        } else if (e.kind === 'ram') this.puffs(9, e.x - e.dx * 30, e.y + 30, 0, -1, 340, 0.65)
        else if (e.kind === 'shell') { this.puffs(8, e.x, e.y + 30, 0, -1, 320, 0.65) }
        break

      case 'dodge':
        this.puffs(5, e.x, e.y, 0, 0, 170, 0.55)
        this.flicks(6, CHALK, e.x, e.y, -e.dx, -e.dy, 0.4, 300, 800, 0.8, C.enemy)
        break

      case 'spawn':
        // It is being scribbled onto the page.
        this.mark(STEPS, s.coil, e.x, e.y, 1, 0, 0.72, 0.72, 0.5, C.enemy)
        this.puffs(4, e.x, e.y, 0, 0, 150, 0.45)
        break

      case 'shotGone': {
        const c = e.side === 'enemy' ? C.enemy : C.parry
        this.mark(POP, s.burst[INK]!, e.x, e.y, e.dx, e.dy, 0.22, 0.36, 0.15, c)
        this.crumbs(6, INK, e.x, e.y, -e.dx, -e.dy, 1.2, 160, 560, 0.7, c)
        this.decals.add(s.burst[INK]!, w.solids, e.x + e.dx * 10, e.y + e.dy * 10, 26, 0.24, 0.17, c, 0.7 * Fx.marksDark)
        break
      }

      case 'parry':
        if (e.perfect) this.parry(w, s, e)
        else {
          this.mark(POP, s.star[e.ball]!, e.x, e.y, e.dx, e.dy, 0.3, 0.5, 0.16, tone(e.ball))
          this.flicks(6, e.ball, e.x, e.y, e.dx, e.dy, 0.8, 400, 900, 0.8, tone(e.ball), true)
        }
        break

      case 'hurt':
        this.mark(POP, s.redStar, e.x, e.y, e.dx, e.dy, 0.6, 1, 0.24, C.danger)
        this.mark(POP, s.scribble, e.x, e.y, e.dx, e.dy, 0.7, 0.95, 0.2, C.danger, 0.03)
        this.crumbs(16, e.ball, e.x, e.y, e.dx, e.dy, 1.1, 300, 1000, 1.1)
        this.puffs(5, e.x, e.y, 0, 0, 220, 0.6)
        this.stain(w, s.mark[e.ball]!, e.x, e.y + 20, 70, 0.6, tone(e.ball), 0.8)
        break

      case 'down':
        this.mark(POP, s.burst[e.ball]!, e.x, e.y, 0, -1, 0.7, 1.15, 0.26, tone(e.ball))
        this.mark(POP, s.loop, e.x, e.y, 1, 0, 1.25, 0.62, 0.36, C.danger)
        this.crumbs(18, e.ball, e.x, e.y, 0, -1, 2.4, 240, 760, 1.1)
        this.stain(w, s.mark[e.ball]!, e.x, e.y + 20, 90, 0.95, tone(e.ball), 0.9)
        break

      case 'heal': this.pluses(w, e.ball, 5, 34); break
      case 'wake': {
        const b = w.balls[e.ball]
        this.pluses(w, e.ball, 10, 60)
        this.marks.ride(this.mark(POP, s.loop, b.x, b.y, 1, 0, 0.5, 1.05, 0.42, C.good), e.ball, w)
        this.mark(POP, s.star[e.ball]!, b.x, b.y, 0, -1, 0.5, 0.85, 0.24, tone(e.ball))
        break
      }

      case 'fall': {
        const y = Math.min(e.y, w.bounds.y1)
        this.mark(WIPE, s.spray[e.ball]!, e.x, y, 0, -1, 0.7, 1, 0.3, tone(e.ball))
        this.crumbs(14, e.ball, e.x, y - 20, 0, -1, 0.5, 500, 1100, 1.2)
        break
      }
      case 'respawn':
        this.trails[e.ball].clear()
        this.marks.ride(this.mark(STEPS, s.coil, e.x, e.y, 1, 0, 0.6, 0.6, 0.34, tone(e.ball)), e.ball, w)
        this.puffs(5, e.x, e.y, 0, 0, 190, 0.5)
        break

      case 'crate':
        this.pieces(PLANK, 13, e.x, e.y, 24, e.dx, e.dy, 420, 330, 0.85, PAPERS)
        this.mark(POP, s.star[INK]!, e.x, e.y, e.dx, e.dy, 0.5, 0.85, 0.2, C.ink)
        this.flicks(7, INK, e.x, e.y, e.dx, e.dy, 1.3, 500, 1200, 1, C.crate)
        this.puffs(9, e.x, e.y, 0, 0, 320, 0.8)
        this.bits.rouse()
        break

      case 'bell':
        for (let i = 0; i < 3; i++) this.mark(POP, s.ring[INK]!, e.x, e.y, 1, 0, 0.35 + 0.1 * i, 0.75 + 0.35 * i, 0.4, i === 1 ? C.chalk : C.ink, i * 0.1)
        this.flicks(7, INK, e.x, e.y, e.dx, e.dy, 0.7, 400, 900, 1)
        break

      case 'checkpoint':
        this.mark(POP, s.loop, e.x, e.y - 40, 1, 0, 0.5, 1.1, 0.5, C.good)
        for (let i = this.many(11); i > 0; i--) this.bits.add(PLUS, CHALK, e.x + rnds() * 60, e.y - rnd() * 40, rnds() * 40, -between(90, 260), between(0.6, 1.1), between(0.5, 0.9), C.good, 1.6, 0)
        break

      case 'fightStart': case 'wave': this.bits.rouse(); break
      case 'fightEnd': this.bits.rouse(); this.party(w); break
    }
  }

  // --- the big ones ----------------------------------------------------------------------

  /** A brush slash in the striker's medium, along the way its partner flies off. */
  private launch(w: World, s: Strokes, e: Extract<SimEvent, { type: 'launch' }>): void {
    const m = other(e.ball), c = tone(m), q = e.power, r = Math.min(e.rally, 12) / 12, big = (0.8 + 0.45 * q) * (1 + 0.3 * r), { x, y, dx, dy } = e
    this.gone[e.ball] = 0
    this.mark(WIPE, s.slash[m]!, x, y, dx, dy, big * 0.95, big * 1.12, 0.32 + 0.08 * q, c)
    this.mark(POP, s.spray[m]!, x, y, dx, dy, 0.75 * big, 1.05 * big, 0.22 + 0.05 * q, c, 0.03)
    this.mark(POP, s.burst[m]!, x - dx * 10, y - dy * 10, dx, dy, 0.6 * big, 0.8 * big, 0.17, c)
    // The other medium answers with a few flicks, so that both balls are in the picture.
    this.flicks(4 + 4 * q, e.ball, x, y, dx, dy, 0.5, 900, 1700, 1.1)
    this.flicks(6 + 6 * q + 4 * r, m, x, y, dx, dy, 0.45, 800, 1700 + 500 * q, 1.4)
    this.crumbs(12 + 14 * q, m, x, y, dx, dy, 0.6, 400, 1300 + 500 * q, 1.1)
    this.puffs(4, x, y, -dx, -dy, 300, 0.6)
    this.ground(w, x, y, 90, 0.5 + 0.4 * q)
    this.stain(w, s.mark[m]!, x, y + 8, 60, 0.5 + 0.35 * q, c, 0.85)
  }

  /** Black and white burst into each other. The biggest thing the two can do. */
  private clash(w: World, s: Strokes, e: Extract<SimEvent, { type: 'clash' }>): void {
    const hit = e.hits > 0, big = hit ? 1.3 : 1.02, { x, y, dx, dy } = e, sheet = lerp(0.65, 1, settings.flash)
    this.gone[0] = this.gone[1] = 0
    this.marks.rays(this.mark(RAYS, s.streak, x, y, 1, 0, 190 * big, 240 * big, 0.26, C.ink), hit ? 22 : 14)
    // Each comes from its own side and goes through to the other.
    this.mark(WIPE, s.slash[INK]!, x + dx * 40, y + dy * 40, -dx, -dy, 1.35 * big, 1.6 * big, 0.4, C.ink)
    this.mark(WIPE, s.slash[CHALK]!, x - dx * 40, y - dy * 40, dx, dy, 1.35 * big, 1.6 * big, 0.4, C.chalk)
    this.mark(POP, s.star[INK]!, x, y, dy, -dx, 1.5 * big, 2.1 * big, 0.3, C.ink)
    this.mark(POP, s.burst[CHALK]!, x + dx * 26, y + dy * 26, dx, dy, 1.3 * big * sheet, 1.75 * big * sheet, 0.32, C.chalk)
    this.mark(POP, s.burst[INK]!, x - dx * 30, y - dy * 30, -dx, -dy, 1 * big, 1.4 * big, 0.3, C.ink)
    this.mark(POP, s.star[CHALK]!, x, y, dx, dy, 1 * big * sheet, 1.5 * big * sheet, 0.27, C.chalk)
    this.mark(POP, s.ring[INK]!, x, y, 1, 0, 0.8 * big, 1.9 * big, 0.36, C.ink, 0.04)
    this.mark(POP, s.ring[CHALK]!, x, y, 0, 1, 0.6 * big, 1.45 * big, 0.4, C.chalk, 0.1)
    this.flicks(12, INK, x, y, -dx, -dy, 0.8, 900, 2300, 1.9)
    this.flicks(12, CHALK, x, y, dx, dy, 0.8, 900, 2300, 1.9)
    this.crumbs(26, INK, x, y, -dx, -dy - 0.4, 1.2, 400, 1600, 1.4)
    this.crumbs(26, CHALK, x, y, dx, dy - 0.4, 1.2, 400, 1600, 1.4)
    this.puffs(12, x, y, 0, 0, 600, 1.1)
    this.ground(w, x, y, 170, 1.3)
    this.stain(w, s.mark[INK]!, x - 34, y + 20, 130, 1.25, C.ink, 0.95)
    this.stain(w, s.mark[CHALK]!, x + 40, y + 20, 130, 1.2, C.chalk, 0.9)
    if (Fx.page) { this.decals.page(s.burst[INK]!, x - dx * 40, y - dy * 40, rnd() * 6, 1.15, C.ink, 0.17); this.decals.page(s.burst[CHALK]!, x + dx * 40, y + dy * 40, rnd() * 6, 1.25, C.chalk, 0.34) }
    if (hit) this.stark(x, y, dx, dy, 1.2)
  }

  /** The special moves. Each has a drawing of its own and, where it is a feat, its name. */
  private move(w: World, s: Strokes, e: Extract<SimEvent, { type: 'move' }>): void {
    const { x, y, dx, dy } = e, m = e.ball === -1 ? INK : e.ball, c = tone(m)
    switch (e.name) {
      case 'stomp':
        // Straight down, as if the brush were pressed into the paper.
        this.mark(WIPE, s.slash[m]!, x, y - 40, 0, 1, 0.95, 1.15, 0.28, c)
        this.mark(POP, s.star[m]!, x, y, 0, 1, 0.6, 0.95, 0.2, c)
        this.flicks(7, m, x, y, 0, 1, 0.35, 900, 1700, 1.3)
        this.say('Stomp!', x, y - 74, 58, m)
        break
      case 'shock': {
        // The floor rings: a stroke running off to each side and everything loose jumps up.
        const reach = Moves.shock / 200
        for (const q of [-1, 1]) {
          this.marks.squash(this.mark(WIPE, s.slash[m]!, x + q * 16, y - 9, q, 0, 0.62 * reach, 0.92 * reach, 0.34, c), 0.62)
          this.marks.squash(this.mark(WIPE, s.spray[1 - m]!, x + q * 24, y - 12, q, -0.12, 0.7 * reach, 1 * reach, 0.28, tone(1 - m), 0.04), 0.6)
          this.flicks(5, m, x, y - 8, q, -0.22, 0.25, 700, 1500, 1.2)
        }
        this.marks.squash(this.mark(POP, s.burst[m]!, x, y - 6, 1, 0, 0.8, 1.35, 0.24, c), 0.5)
        this.crumbs(18, m, x, y - 10, 0, -1, 1.1, 400, 1100, 1.2)
        this.ground(w, x, y - 6, 60, 1.6)
        this.stain(w, s.mark[m]!, x, y, 30, 1.25, c, 0.95)
        for (const q of [-1, 1]) this.decals.add(s.smear[m]!, w.solids, x + q * 92, y, 20, 0.9, 1.1, c, 0.75 * Fx.marksDark)
        break
      }
      case 'skip':
        // Flat stones on water: a low dash along the floor and a flattened ring left behind.
        this.marks.squash(this.mark(POP, s.ring[m]!, x, y - 3, 1, 0, 0.3, 0.62, 0.26, c), 0.28)
        this.mark(WIPE, s.dash[m]!, x + dx * 30, y - 6, dx, 0, 1.1, 1.5, 0.18, c)
        this.flicks(5 + Math.min(e.n, 5), m, x, y - 6, -dx, -0.35, 0.3, 400, 1000, 1)
        this.puffs(5, x, y, -dx * 0.4, -1, 300, 0.55)
        this.skid(w, m as BallId, x, y, 0.7)
        this.say(e.n > 1 ? `Skip x${e.n}` : 'Skip', x, y - 92, 40 + 4 * Math.min(e.n, 6), m)
        break
      case 'kick':
        this.marks.squash(this.mark(POP, s.burst[m]!, x, y, 0, 1, 0.5, 0.85, 0.2, c), 0.55)
        this.mark(WIPE, s.slash[m]!, x, y, dx * 0.55, -0.85, 0.62, 0.8, 0.28, c)
        this.flicks(7, m, x, y, dx, 0.7, 0.5, 400, 1000, 1.1)
        this.puffs(6, x, y, dx, 0, 300, 0.6)
        this.stain(w, s.mark[m]!, x, y, 24, 0.7, c, 0.85)
        this.say('Wall kick', x + dx * 84, y - 60, 46, m)
        break
      case 'drive':
        this.mark(WIPE, s.streak, x - dx * 30, y - dy * 30, dx, dy, 0.9, 1.15, 0.24, c)
        this.flicks(9, m, x, y, dx, dy, 0.16, 1300, 2300, 1.5)
        break
      case 'twin':
        for (const b of w.balls) {
          this.mark(WIPE, s.slash[b.id]!, b.x, y + 6, 0, -1, 0.85, 1.05, 0.36, tone(b.id), b.id * 0.03)
          this.crumbs(8, b.id, b.x, y - 6, 0, -1, 0.7, 300, 900, 1.1)
          this.stain(w, s.mark[b.id]!, b.x, y, 24, 0.55, tone(b.id), 0.8)
        }
        this.ground(w, x, y - 4, 60, 1.1)
        this.say('Twin leap', x, y - 128, 54, INK)
        break
      case 'whirl':
        this.mark(POP, s.ring[INK]!, x, y, 1, 0, 0.7, 1.5, 0.44, C.ink)
        this.mark(POP, s.ring[CHALK]!, x, y, -1, 0, 0.55, 1.2, 0.48, C.chalk, 0.06)
        this.mark(POP, s.star[INK]!, x, y, 1, 0, 0.9, 1.5, 0.26, C.ink)
        this.mark(POP, s.star[CHALK]!, x, y, 0, 1, 0.7, 1.25, 0.26, C.chalk, 0.03)
        for (const q of [INK, CHALK]) { this.crumbs(16, q, x, y, 0, -1, 3.1, 400, 1200, 1.2); this.flicks(9, q, x, y, 0, -1, 3.1, 700, 1500, 1.4) }
        this.stain(w, s.mark[INK]!, x - 30, y + 24, 130, 1, C.ink, 0.9)
        this.stain(w, s.mark[CHALK]!, x + 36, y + 24, 130, 1, C.chalk, 0.85)
        this.say('Whirl!', x, y - 178, 74, INK)
        break
      case 'release':
        // Let go like a sling: its own medium, all in one direction.
        this.gone[m as BallId] = 0
        this.mark(WIPE, s.slash[m]!, x, y, dx, dy, 1.2, 1.45, 0.36, c)
        this.mark(POP, s.spray[m]!, x, y, dx, dy, 0.95, 1.3, 0.24, c, 0.03)
        this.mark(POP, s.ring[1 - m]!, x - dx * 60, y - dy * 60, dx, dy, 0.7, 1.3, 0.3, tone(1 - m))
        this.flicks(11, m, x, y, dx, dy, 0.35, 1100, 2300, 1.7)
        this.crumbs(18, m, x, y, dx, dy, 0.5, 500, 1700, 1.2)
        break
    }
  }

  /** A word written where it happened, in the hand of the ball that did it. */
  private say(word: string, x: number, y: number, size: number, m: number): void {
    if (settings.numbers) this.words.add(-1, 0, word, x, y, size, tone(m), tone(1 - m), 0.85)
  }

  /** Two circles in ultramarine, drawn round the spot in one go, and the attack flicked back. */
  private parry(w: World, s: Strokes, e: Extract<SimEvent, { type: 'parry' }>): void {
    const { x, y, dx, dy } = e, m = e.ball
    this.marks.rays(this.mark(RAYS, s.streak, x, y, 1, 0, 150, 185, 0.2, C.parry), 11)
    this.mark(POP, s.star[m]!, x, y, dx, dy, 0.75, 1.15, 0.24, tone(m))
    this.mark(POP, s.redStar, x, y, dx, dy, 0.7, 1.05, 0.22, C.parry, 0.02)
    this.mark(POP, s.ring[INK]!, x, y, 1, 0, 0.55, 1.35, 0.4, C.parry)
    this.mark(POP, s.ring[INK]!, x, y, -1, 0, 0.34, 0.86, 0.42, C.parry, 0.06)
    this.mark(WIPE, s.slash[m]!, x, y, dx, dy, 0.9, 1.2, 0.34, C.parry)
    this.flicks(9, CHALK, x, y, dx, dy, 0.5, 900, 2200, 1.4, C.parry, true)
    this.flicks(6, m, x, y, dx, dy, 0.5, 900, 2000, 1.3)
    this.crumbs(14, INK, x, y, dx, dy, 0.8, 400, 1300, 1.1, C.parry)
    this.ground(w, x, y, 90, 0.8)
    this.stain(w, s.mark[INK]!, x, y + 16, 80, 0.6, C.parry, 0.75)
    this.stark(x, y, dx, dy, 0.8)
  }

  /** It comes apart into the strokes it was drawn with. */
  private kill(w: World, s: Strokes, e: Extract<SimEvent, { type: 'kill' }>): void {
    const o = e.overkill, m = e.how === 'ball' ? this.lastBy(w) : INK, { x, y, dx, dy } = e
    this.lastKill.x = x; this.lastKill.y = y
    if (e.how === 'pit') { this.puffs(10, x, Math.min(y, w.bounds.y1), 0, -1, 320, 0.9, C.enemy); return }
    const stuff = e.kind === 'dummy' ? STRAW : e.kind === 'shell' ? PLATES : BEAST, red = e.kind === 'dummy' ? C.crate : C.enemy
    this.mark(POP, s.redStar, x, y, dx, dy, 1 + 0.4 * o, 1.5 + 0.6 * o, 0.32, red)
    this.mark(POP, s.scribble, x, y, dx, dy, 1 + 0.3 * o, 1.35 + 0.5 * o, 0.28, C.enemyDark, 0.03)
    this.mark(POP, s.star[m]!, x, y, dx, dy, 0.8 + 0.3 * o, 1.15 + 0.5 * o, 0.22, tone(m))
    this.mark(WIPE, s.slash[m]!, x - dx * 60, y - dy * 60, dx, dy, 1.1 + 0.3 * o, 1.3 + 0.4 * o, 0.36, tone(m))
    this.mark(POP, s.burst[CHALK]!, x + dx * 60, y + dy * 60, dx, dy, 0.8, 1.35 + 0.5 * o, 0.3, red, 0.07)
    this.pieces(PIECE, 22 + 20 * o, x, y, 24, dx, dy, 460 + 560 * o, 360 + 280 * o, 0.95 + 0.2 * o, stuff)
    this.flicks(9 + 8 * o, CHALK, x, y, dx, dy, 0.7, 900, 2000 + 600 * o, 1.7, red)
    this.crumbs(14 + 10 * o, m, x, y, dx, dy, 1, 400, 1400, 1.3)
    this.puffs(8 + 5 * o, x, y, 0, 0, 440 + 200 * o, 0.95, red)
    this.ground(w, x, y, 130, 0.9 + 0.5 * o)
    this.stain(w, s.stain, x, y + 24, 130, 0.95 + 0.35 * o, red, 0.85)
    this.stain(w, s.mark[m]!, x + dx * 80, y + dy * 80 + 10, 110, 0.7 + 0.3 * o, tone(m), 0.85)
    if (Fx.page) this.decals.page(s.scribble, x + dx * 40, y + dy * 40, Math.atan2(dy, dx), 1.2, red, 0.18)
    if (e.last) {
      this.marks.rays(this.mark(RAYS, s.streak, x, y, 1, 0, 230, 300, 0.4, C.ink), 24)
      this.mark(POP, s.ring[INK]!, x, y, 1, 0, 1, 2.5, 0.5, C.ink, 0.05)
      this.mark(POP, s.ring[CHALK]!, x, y, 0, 1, 0.8, 1.9, 0.5, C.chalk, 0.13)
      this.stark(x, y, dx, dy, 1.25)
    } else if (o > 0.75) this.stark(x, y, dx, dy, 0.75)
  }

  /** The ball that is moving faster is the one that did it. */
  private lastBy(w: World): number { const [a, b] = w.balls; return Math.hypot(a.vx, a.vy) > Math.hypot(b.vx, b.vy) ? INK : CHALK }

  private skid(w: World, id: BallId, x: number, y: number, f: number): void {
    const s = this.s!
    this.decals.add(s.smear[id]!, w.solids, x, y, 16, 0.4 + 0.6 * f, 0.7 + 0.4 * f, tone(id), (0.5 + 0.3 * f) * Fx.marksDark)
  }

  /** A press that could not do anything still gets an answer, right above the ball. */
  private no(w: World, s: Strokes, id: BallId): void {
    const b = w.balls[id]
    this.marks.ride(this.mark(POP, s.cross, b.x, b.y - b.r - 24, 1, 0, 0.75, 0.8, 0.3, tone(id), 0, true), id, w)
  }

  private pluses(w: World, id: BallId, n: number, spread: number): void {
    const b = w.balls[id]
    for (let i = this.many(n); i > 0; i--) {
      const a = rnd() * Math.PI * 2, o = between(b.r + 4, b.r + spread)
      this.bits.add(PLUS, CHALK, b.x + Math.cos(a) * o, b.y + Math.sin(a) * o * 0.8, b.vx * 0.3, b.vy * 0.2 - between(60, 170), between(0.45, 0.85), between(0.5, 0.9), C.good, 1.8, 0)
    }
  }

  private number(w: World, e: Extract<SimEvent, { type: 'hit' }>): void {
    if (!settings.numbers) return
    let x = e.x, y = e.y - 26
    for (const f of w.enemies) {
      if (f.id !== e.enemy) continue
      x = f.x; y = f.y - f.r - 16
      // Not on top of the ball that did it: beside the enemy instead, on the side the hit went to.
      for (const b of w.balls) if (!e.clash && Math.abs(b.x - x) < b.r + 40 && b.y < f.y && b.y > y - b.r - 60) {
        x = f.x + (e.dx >= 0 ? 1 : -1) * (f.r + 42)
        y = f.y - f.r * 0.4
        break
      }
      break
    }
    const c = e.by === -1 ? C.parry : e.weak && !e.clash ? C.weak : tone(e.by), halo = e.weak || e.by !== INK ? C.ink : C.chalk, chain = Math.min(e.chain, 9)
    if (e.clash) this.words.add(e.enemy, e.dmg, 'Clash!', x, y, 74, C.ink, C.chalk, 1.1)
    else if (e.chain > 0) this.words.add(e.enemy, e.dmg, `Carom x${e.chain + 1}`, x, y, 50 + 3 * chain, c, halo, 0.95)
    else if (e.weak) this.words.add(e.enemy, e.dmg, 'Weak!', x, y, 52, c, halo, 0.85)
    else this.words.add(e.enemy, e.dmg, '', x, y, 42 + 13 * e.size, c, halo, 0.7)
  }

  private party(w: World): void {
    const [a, b] = w.balls, none = Number.isNaN(this.lastKill.x)
    const x = none ? (a.x + b.x) / 2 : this.lastKill.x, y = none ? Math.min(a.y, b.y) - 60 : this.lastKill.y
    for (let i = this.many(80); i > 0; i--) {
      const s = i & 1 ? 1 : -1, q = -Math.PI / 2 + s * between(0.08, 0.85), v = between(500, 1500)
      this.bits.add(SCRAP, CHALK, x + s * between(0, 40), y - between(0, 30), Math.cos(q) * v, Math.sin(q) * v, between(1.6, 3), between(0.55, 1.05), PAPERS[Math.floor(rnd() * PAPERS.length)]!, 2.6, 620, rnd() * 9, between(3, 8) * s)
    }
  }

  // --- every frame -----------------------------------------------------------------------

  /** dt: real seconds. Runs on during hitstop; in slow motion it follows most of the way. */
  update(w: World, dt: number): void {
    dt = clamp(dt, 0, 0.1)
    this.t += dt
    this.solids = w.solids
    const r = this.room, d = w.bounds
    if (r[0] !== w.solids.length || r[1] !== d.x0 || r[2] !== d.x1 || r[3] !== d.y0) {
      this.decals.clear()
      r[0] = w.solids.length; r[1] = d.x0; r[2] = d.x1; r[3] = d.y0
    }
    const slow = settings.slowMotion && w.slow.t > 0 ? w.slow.scale : 1, frozen = w.freeze > 0
    const held = w.held.on
    // While the player has stopped time the page is a still drawing: nothing on it moves at all.
    const go = held ? 0 : dt * (frozen ? 1 : lerp(1, slow, 0.75))
    this.heldT = creep(this.heldT, held ? 1 : 0, dt * (held ? 5 : 9))
    this.bits.limit = Math.min(Fx.most, MAX_BITS)
    this.decals.limit = Fx.marks
    this.marks.beat = Fx.drawings
    // Trails wait during hitstop: that still picture is where they are looked at.
    if (!frozen && !held) { for (const b of w.balls) this.ball(w, b, dt * slow); this.foes(w, dt * slow) }
    this.bits.step(go, w.solids)
    this.marks.step(go)
    this.words.step(held ? 0 : dt)
    this.aim.step(w, dt)
    this.slowT = creep(this.slowT, slow < 0.3 ? 1 : 0, dt * 7) // only for the long, heavy slow motion
    this.overT = creep(this.overT, w.over ? 1 : 0, dt * 6)
  }

  private ball(w: World, b: Ball, dt: number): void {
    const v = Math.hypot(b.vx, b.vy), id = b.id, hot = b.mode === 'hot', seek = b.mode === 'seek'
    this.trails[id].step(b, dt, hot ? Fx.trailWide * (b.pierce ? 0.62 : 0.72 + 0.28 * smooth(500, 2200, v)) : seek ? 0.72 * Fx.trailWide : 0, !hot)
    if (w.whirl) {
      // Flung off outwards while they spin.
      if (rnd() < 60 * dt * Fx.amount) { const ox = b.x - w.whirl.x, oy = b.y - w.whirl.y, l = Math.hypot(ox, oy) || 1; this.bits.add(CRUMB, id, b.x, b.y, b.vx * 0.5 + (ox / l) * 420, b.vy * 0.5 + (oy / l) * 420, 0.9, between(0.6, 1.2), tone(id), 1, 1500, 0, rnds() * 12) }
      return
    }
    if (hot && v > 900 && dt > 0) {
      const to = this.gone[id]! += v * dt
      // Lines that run along with it at first, then only a loose drop now and then.
      if (to < 640 && rnd() < 80 * dt * Fx.amount) {
        const ux = b.vx / v, uy = b.vy / v, o = between(18, 54) * (rnd() < 0.5 ? -1 : 1), back = between(-10, 70)
        this.bits.add(DASH, id, b.x - uy * o - ux * back, b.y + ux * o - uy * back, b.vx * 0.62, b.vy * 0.62, between(0.14, 0.26), between(0.6, 1.1), tone(id), 1.5, 0)
      }
      if (rnd() < 26 * dt * Fx.amount) this.bits.add(CRUMB, id, b.x, b.y, b.vx * between(0.1, 0.4) + rnds() * 120, b.vy * between(0.1, 0.4) + rnds() * 120, 0.9, between(0.4, 0.9), tone(id), 1, 1500, 0, rnds() * 12)
    }
    if (!b.grounded || v < 240) { this.rolled[id] = 0; return }
    this.rolled[id]! += v * dt
    const every = hot ? 36 : 56
    for (let n = 0; this.rolled[id]! > every && n < 4; n++) {
      this.rolled[id]! -= every
      const f = clamp01(v / 1600), side = Math.sign(b.vx) || 1
      if (rnd() < Fx.amount) this.bits.add(PUFF, CHALK, b.x - b.gnx * b.r - side * 6, b.y - b.gny * b.r - 4, -b.vx * between(0.02, 0.14), -between(30, 130) * (0.6 + f), between(0.24, 0.44), (0.28 + 0.4 * f) * between(0.7, 1.2), POWDER, 4, -40)
      // A launched ball that rolls paints the floor.
      if (hot && v > 520 && rnd() < 0.5) this.skid(w, id, b.x - b.gnx * b.r, b.y - b.gny * b.r, f)
    }
  }

  /** Dust under a charge, the smear behind shots, and beaten beasts crumbling as they fly. */
  private foes(w: World, dt: number): void {
    this.corpseT += dt
    const smoke = this.corpseT > 0.03
    if (smoke) this.corpseT = 0
    for (const e of w.enemies) {
      if (e.act === 'dead') {
        const red = e.kind === 'dummy' ? C.crate : e.kind === 'shell' ? C.armor : C.enemy
        if (smoke) this.bits.add(PUFF, CHALK, e.x + rnds() * 12, e.y + rnds() * 12, e.vx * 0.12, e.vy * 0.12 - 30, between(0.26, 0.44), between(0.45, 0.8), red, 3, -40)
        if (e.actT + dt * 1.5 < e.actDur || this.popped.includes(e.id)) continue
        this.popped.copyWithin(1, 0)
        this.popped[0] = e.id
        this.mark(POP, this.s!.burst[CHALK]!, e.x, e.y, 0, -1, 0.5, 0.85, 0.2, red)
        this.pieces(PIECE, 7, e.x, e.y, 12, 0, -1, 120, 260, 0.75, e.kind === 'dummy' ? STRAW : BEAST)
        continue
      }
      if (e.kind !== 'ram' || e.act !== 'attack' || !e.grounded) continue
      this.charge += Math.abs(e.vx) * dt
      if (this.charge < 40) continue
      this.charge = 0
      this.bits.add(PUFF, CHALK, e.x - Math.sign(e.vx) * e.r * 0.8, e.y + e.r - 5, -e.vx * 0.1, -between(40, 150), between(0.3, 0.55), between(0.45, 0.85), POWDER, 4, -40)
    }
    this.shotT += dt
    if (this.shotT < 0.04) return
    this.shotT = 0
    for (const q of w.shots) this.bits.add(CRUMB, INK, q.x - q.vx * 0.02, q.y - q.vy * 0.02, q.vx * 0.3 + rnds() * 30, q.vy * 0.3 + rnds() * 30, 0.4, between(0.4, 0.75), q.side === 'enemy' ? C.enemy : C.parry, 2, 500)
  }

  /** Behind the balls and enemies: nearly everything. */
  under(p: Painter, w: World, a: number, v: View): void {
    const s = this.s ??= strokes(p), beat = Math.floor(this.t * Fx.drawings)
    p.space('world')
    // On the bare page of the impact frame there is only ink.
    if (this.stage.impact.t > 0) { this.marks.draw(p, w, a, v, false, C.ink); return }
    this.decals.draw(p, v, w.solids)
    this.bits.draw(p, s, v, false, beat, Fx.dust * (settings.highContrast ? 0.6 : 1))
    if (this.heldT > 0.01) this.plan(p, s, w, v, beat)
    if (settings.preview !== 'off' || w.held.on) this.aim.draw(p, s, w, a, Fx.aim, beat)
    for (const b of w.balls) if (Fx.trail > 0) this.trails[b.id].draw(p, s, b.id, lerp(b.px, b.x, a), lerp(b.py, b.y, a), Fx.trail, tone(b.id))
    this.marks.draw(p, w, a, v, false)
  }

  /**
   * Time stands still, so the page shows how the picture is built: thin construction lines through
   * everything that matters, drawn on in one go, and a thick stroke where both balls will meet.
   */
  private plan(p: Painter, s: Strokes, w: World, v: View, beat: number): void {
    const k = this.heldT, on = 1 - (1 - k) ** 3, wide = 1.7 / v.zoom, [a, b] = w.balls, hw = v.w * 0.5, hh = v.h * 0.5
    // The frame and its middle.
    for (let i = -1; i <= 1; i++) {
      const x = v.x + i * hw * 0.66, y = v.y + i * hh * 0.66
      p.line(x - 6, v.y - hh * on, x + 6, v.y + hh * on, wide, C.ink, 0.13)
      p.line(v.x - hw * on, y + 4, v.x + hw * on, y - 4, wide, C.ink, 0.13)
    }
    for (const c of w.balls) {
      const l = 210 * on
      p.line(c.x - l, c.y + 3, c.x + l * 1.15, c.y - 3, wide, C.ink, 0.42)
      p.line(c.x + 3, c.y - l, c.x - 3, c.y + l * 0.8, wide, C.ink, 0.42)
      p.ring(c.x, c.y, c.r * 1.75 * on, wide, C.ink, 0.4)
      p.arc(c.x, c.y, c.r * 2.5, wide, -2.5, -2.5 + 1.9 * on, C.ink, 0.34)
    }
    for (const e of w.enemies) {
      if (e.act === 'dead' || Math.abs(e.x - v.x) > hw + 60 || Math.abs(e.y - v.y) > hh + 60) continue
      // Boxed in, as when measuring a figure.
      const g = e.r * 1.3, o = g * 1.35 * on
      p.line(e.x - o, e.y - g, e.x + o, e.y - g - 2, wide, C.enemyDark, 0.45); p.line(e.x - o, e.y + g, e.x + o, e.y + g + 2, wide, C.enemyDark, 0.45)
      p.line(e.x - g, e.y - o, e.x - g + 2, e.y + o, wide, C.enemyDark, 0.45); p.line(e.x + g, e.y - o, e.x + g - 2, e.y + o, wide, C.enemyDark, 0.45)
    }
    const [o0, o1] = w.held.orders
    if (!o0.strike || !o1.strike) return
    // Each ball's half of the way in its own medium, up to where they meet.
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, an = Math.atan2(dy, dx), half = d / 2 - 26, set = s.under, sz = Math.max(0.02, half / set[0]!.w)
    p.sprite(set[0]!, a.x + (dx / d) * 26, a.y + (dy / d) * 26, sz, 1.9, an, 1, C.ink)
    p.sprite(set[1]!, b.x - (dx / d) * 26, b.y - (dy / d) * 26, sz, 1.9, an + Math.PI, 1, C.chalk)
    p.sprite(s.star[1]![(beat >> 2) % 3]!, a.x + dx / 2, a.y + dy / 2, 0.42, 0.42, 0, 1, C.chalk)
    p.sprite(s.star[0]![(beat >> 2) % 3]!, a.x + dx / 2, a.y + dy / 2, 0.34, 0.34, 0.4, 1, C.ink)
  }

  /** In front of them: flicks, numbers, and the strokes at the edge of the page. */
  over(p: Painter, w: World, a: number, v: View): void {
    const s = this.s!, beat = Math.floor(this.t * Fx.drawings)
    p.space('world')
    if (this.stage.impact.t > 0) { this.marks.draw(p, w, a, v, true, C.ink); return }
    this.marks.draw(p, w, a, v, true)
    this.bits.draw(p, s, v, true, beat, 1)
    this.words.draw(p, v, Fx.numbers, settings.highContrast ? 1.8 : 1)
    const on = Math.max(0.6 * this.slowT, this.overT) * Fx.fringe
    if (on < 0.05) return
    p.space('screen')
    const W = p.width, H = p.height, set = s.edge, i = beat & 1, tall = H / 700, out = (1 - on) * 150
    p.sprite(set[i]!, -out, H / 2, 1, tall, 0, 1, C.ink)
    p.sprite(set[1 - i]!, W + out, H / 2, 1, tall, Math.PI, 1, C.ink)
    p.space('world')
  }

  /** For tests and the debug menu. */
  get counts(): { bits: number; marks: number; decals: number; words: number } {
    return { bits: this.bits.count, marks: this.marks.count, decals: this.decals.count, words: this.words.count }
  }
}
