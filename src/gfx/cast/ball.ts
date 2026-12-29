// One living ball: how it squashes, where it looks, and how it shows on its own body what it can do.
//
//   strike ready    full of ink or chalk. Spent: run dry, and it fills up again from below
//   launched        brush marks torn from its back, stretched along its path, eyes wide
//   parry window    an ultramarine brush circle as far out as attacks are really caught, a second one closing in
//   down            sagging, dry, spirals for eyes, and a ring of strokes that turns green as it wakes
//   health          tally marks above it, only while they matter

import { C } from '../../palette.ts'
import { settings } from '../../settings.ts'
import { Move } from '../../sim/balls.ts'
import { reach, Rules } from '../../sim/combat.ts'
import { other, type Ball, type SimEvent, type World } from '../../sim/types.ts'
import type { Painter, Sprite } from '../api.ts'
import { Look, Squish, TAU, clamp, clamp01, ease, lerp } from '../look.ts'
import { LIGHTS, R, TREADS, type BallSet, type EyeKind } from './ballArt.ts'
import { ENSO, type Marks } from './marks.ts'

type Mood = 'calm' | 'wince' | 'set' | 'happy' | 'wide'

const LIT = -Math.PI * 0.75 // the light comes from the upper left

export class BallActor {
  readonly q = new Squish()
  /** Where it was drawn last. */
  x = 0; y = 0
  private cx = 0; private cy = 1; private cling = 0 // the last surface it touched, and how much it still leans on it
  private lx = 0; private ly = 0 // where the eyes look, -1..1
  private blink = 0; private nextBlink = 1 + Math.random() * 3
  private glance = 0; private gx = 0; private gy = 0
  private mood: Mood = 'calm'; private moodT = 0
  private heat = 0; private hx = 1; private hy = 0
  private fill = 1; private popT = 0
  private limp = 0; private wake = 0
  private hp = -1; private lost = 0; private lostN = 0; private gain = 0; private pips = 0
  private t = Math.random() * 10
  private step = -1; private roll = 0; private dt = 0 // the last drawing: when, how far it had rolled, how much since the one before
  private flip = 1
  private readonly part: Sprite = { page: 0, u: 0, v: 0, uw: 0, vh: 0, w: 0, h: 0, ax: 0, ay: 0 }

  private feel(m: Mood, t: number): void { this.mood = m; this.moodT = t }

  event(e: SimEvent, w: World, id: 0 | 1): void {
    const b = w.balls[id]
    switch (e.type) {
      case 'launch': {
        const mine = e.ball === id, k = Look.squash * (0.75 + 0.45 * e.power)
        // The hitstop shows the moment of contact: both flattened against each other. Then it springs out.
        this.q.set(e.dx, e.dy, -k * (mine ? 1 : 0.75))
        this.cling = 0
        if (mine) this.feel('wide', 0.55)
        break
      }
      case 'clash': this.q.set(e.dx, e.dy, -Look.squash * 1.35); this.feel('wince', 0.25); break
      case 'jump': if (e.ball === id) { this.q.knock(0, 1, 0.3); this.cling = 0 } break
      case 'land': if (e.ball === id) this.press(b.gnx, b.gny, e.speed / 1150); break
      case 'bounce': if (e.ball === id) this.press(e.nx, e.ny, e.speed / 1150); break
      case 'blocked': if (e.ball === id) { this.q.knock(this.hx, this.hy, -0.3); this.feel('wince', 0.4) } break
      case 'denied': if (e.ball === id) this.q.knock(1, 0, 0.09); break
      case 'recharge': if (e.ball === id) this.popT = 0.25; break
      case 'hit': if (e.by === id) this.press(-e.dx, -e.dy, 0.55 + e.size * 0.6); break
      case 'armor': if (b.mode !== 'free' && Math.hypot(b.x - e.x, b.y - e.y) < 90) { this.press(-e.dx, -e.dy, 0.9); this.feel('wince', 0.25) } break
      case 'parry': if (e.ball === id) { this.q.knock(e.dx, e.dy, 0.3); this.feel('happy', 0.7) } break
      case 'hurt': if (e.ball === id) { this.press(-e.dx, -e.dy, 1); this.feel('wince', 0.6) } break
      case 'down': if (e.ball === id) this.q.knock(0, 1, -0.4); break
      case 'wake': if (e.ball === id) { this.q.knock(0, 1, 0.4); this.popT = 0.3; this.feel('happy', 1) } break
      case 'heal': if (e.ball === id) this.gain = 0.5; break
      case 'checkpoint': case 'fightEnd': this.feel('happy', 1.2); break
      case 'respawn': if (e.ball === id) { this.q.clear(); this.q.knock(0, 1, 0.35) } break
    }
  }

  /** Flattens it against a surface whose normal is n. */
  private press(nx: number, ny: number, k: number): void {
    this.q.knock(nx, ny, -Look.squash * 1.15 * clamp01(k))
    this.cx = -nx; this.cy = -ny; this.cling = 1
  }

  update(w: World, b: Ball, dt: number): void {
    const v = Math.hypot(b.vx, b.vy), fast = b.mode !== 'free'
    this.t += dt
    this.moodT -= dt
    if (this.moodT <= 0) this.mood = 'calm'

    if (b.grounded && !fast) { this.cx = -b.gnx; this.cy = -b.gny; this.cling = 1 } else this.cling = ease(this.cling, 0, 14, dt)
    if (fast && v > 60) this.q.aim(b.vx / v, b.vy / v, Look.stretch * clamp(v / 1500, 0, 1.25))
    else if (b.down && b.grounded) this.q.aim(b.gnx, b.gny, -0.24)
    else if (!b.grounded && v > 60) this.q.aim(b.vx / v, b.vy / v, 0.12 * clamp01(v / 1200))
    // Breathing: only a few hundredths, enough to be alive.
    else this.q.aim(b.gnx, b.gny, b.down ? 0 : 0.024 * Math.sin(this.t * 2.4) - 0.008)
    this.q.step(dt * (w.freeze > 0 ? Look.hold : 1))

    this.heat = ease(this.heat, b.mode === 'hot' ? 0.6 + 0.4 * b.power : b.mode === 'seek' ? 0.45 : 0, b.mode === 'hot' ? 40 : 9, dt)
    if (v > 30) { this.hx = b.vx / v; this.hy = b.vy / v }
    this.fill = b.charges > 0 ? ease(this.fill, 1.02, 16, dt) : ease(this.fill, b.recharge, 24, dt)
    if (this.fill > 1) this.fill = 1
    this.popT = Math.max(0, this.popT - dt)
    this.limp = ease(this.limp, b.down ? 1 : 0, b.down ? 7 : 14, dt)
    this.wake = ease(this.wake, b.wake, 12, dt)

    if (this.hp < 0) this.hp = b.hp
    if (b.hp < this.hp) { this.lost = 0.9; this.lostN = this.hp - b.hp } else if (b.hp > this.hp) this.gain = 0.5
    this.hp = b.hp
    this.lost = Math.max(0, this.lost - dt); this.gain = Math.max(0, this.gain - dt)
    const show = !b.down && (b.hp < b.maxHp || w.fight.on || this.gain > 0 || this.lost > 0)
    this.pips = ease(this.pips, show ? 1 : 0, show ? 16 : 4, dt)

    // A new drawing twelve times a second; between them only the place and the squash change.
    const step = Math.floor(this.t * 12)
    if (step !== this.step) {
      this.step = step
      this.dt = b.angle - this.roll
      this.roll = b.angle
      this.flip = Math.random() < 0.5 ? -1 : 1
    }
    this.watch(w, b, dt)
  }

  /** The nearest threat, else the partner, now and then something of its own. */
  private watch(w: World, b: Ball, dt: number): void {
    const p = w.balls[other(b.id)]
    let tx = p.x, ty = p.y, best = 620
    for (const e of w.enemies) {
      if (e.act !== 'windup' && e.act !== 'attack') continue
      const d = Math.hypot(e.x - b.x, e.y - b.y)
      if (d < best) { best = d; tx = e.x; ty = e.y }
    }
    for (const s of w.shots) {
      const d = Math.hypot(s.x - b.x, s.y - b.y) * 0.7
      if (s.side === 'enemy' && d < best) { best = d; tx = s.x; ty = s.y }
    }
    let dx = tx - b.x, dy = ty - b.y
    const l = Math.hypot(dx, dy) || 1
    dx /= l; dy /= l
    if (b.mode === 'hot') { dx = this.hx; dy = this.hy }
    this.glance -= dt
    if (best === 620 && b.restT > 2.5) {
      if (this.glance < -1.6) { this.glance = 0.5 + Math.random() * 0.7; const t = Math.random() * TAU; this.gx = Math.cos(t); this.gy = Math.sin(t) * 0.6 }
      if (this.glance > 0) { dx = this.gx; dy = this.gy }
    } else this.glance = 0
    this.lx = ease(this.lx, dx, 15, dt); this.ly = ease(this.ly, dy, 15, dt)

    this.nextBlink -= dt
    if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = Math.random() < 0.2 ? 0.22 : 1.6 + Math.random() * 3.4 }
    this.blink = Math.max(0, this.blink - dt)
  }

  draw(p: Painter, set: BallSet, marks: Marks, b: Ball, a: number, impact: boolean): void {
    const q = this.q, boil = Math.floor(this.t * 8), size = b.r / R
    // Moved so that a flattened ball still touches what it is pressed against.
    const m = b.r * (1 - q.reach(this.cx, this.cy)) * this.cling
    const x = this.x = b.px + (b.x - b.px) * a + this.cx * m, y = this.y = b.py + (b.y - b.py) * a + this.cy * m
    const round = q.along < 1.03, th = round ? 0 : Math.atan2(q.ay, q.ax)
    const sx = (round ? 1 + (q.along - 1) * (q.ax * q.ax - q.ay * q.ay) : q.along) * size, sy = (round ? 1 / (sx / size) : q.across) * size
    let alpha = 1
    // Mercy time blinks. With flashing turned down it is simply see-through instead.
    if (b.inv > 0 && !b.down) alpha = settings.flash > 0.3 ? (Math.floor(this.t * 12) % 2 ? 0.38 : 1) : 0.62

    if (this.heat > 0.12 && !b.down) {
      const k = this.heat, dir = Math.atan2(this.hy, this.hx)
      p.sprite(set.mane[this.step % set.mane.length]!, x, y, size * (0.55 + 0.6 * k) * (0.6 + 0.4 * q.along), size * (0.8 + 0.2 * k) * this.flip, dir, alpha * clamp01(k * 3))
    }

    // The body, with the baked light turned back by as much as the sprite is turned.
    const l = LIT - th, cl = Math.cos(l), sl = Math.sin(l), mx = cl < 0 ? -1 : 1, my = sl < 0 ? -1 : 1
    const f = Math.round((Math.atan2(Math.abs(sl), Math.abs(cl)) / (TAU / 4)) * (LIGHTS - 1))
    const full = set.body[f]!, dry = set.spent[f]!, fs = full[boil % full.length]!, ds = dry[boil % dry.length]!
    const fill = this.limp > 0.5 ? 0 : this.fill
    if (settings.highContrast) p.ellipse(x, y, (R + 4.5) * sx, (R + 4.5) * sy, th, b.id === 0 ? C.chalk : C.ink, alpha)
    if (fill < 0.985) p.sprite(ds, x, y, sx * mx, sy * my, th, alpha)
    if (fill >= 0.985) p.sprite(fs, x, y, sx * mx, sy * my, th, alpha)
    else if (fill > 0.02) this.level(p, fs, x, y, sx, sy, mx, my, th, fill, alpha)

    // Seam and grip, as it has rolled.
    const spin = this.roll, quick = Math.abs(this.dt) > 1.15
    if (quick) p.sprite(set.treadFast[this.step % 2]!, x, y, sx, sy, round ? this.step * 2.4 : th, alpha)
    else if (round) p.sprite(set.tread[0]!, x, y, size, size, spin, alpha)
    else {
      const k = Math.round(((spin - th) / Math.PI) * TREADS)
      p.sprite(set.tread[((k % TREADS) + TREADS) % TREADS]!, x, y, sx, sy, th, alpha)
    }
    if (!impact || b.id === 1) this.face(p, set, b, x, y, size, alpha)
    if (this.popT > 0) { const k = 1 - this.popT / 0.25; p.sprite(marks.glint[boil % 2]!, x - 15 * size, y - 16 * size, 0.7 + k * 0.7, 0.7 + k * 0.7, k * 0.5, clamp01(this.popT * 12)) }
  }

  /** The full ball as far up as it has been refilled. Cut on whichever side of the picture is nearest to level. */
  private level(p: Painter, s: Sprite, x: number, y: number, sx: number, sy: number, mx: number, my: number, th: number, t: number, a: number): void {
    const o = this.part, up = Math.cos(th) * my, wide = Math.sin(th) * mx
    o.page = s.page; o.u = s.u; o.v = s.v; o.uw = s.uw; o.vh = s.vh; o.w = s.w; o.h = s.h; o.ax = s.ax; o.ay = s.ay
    if (Math.abs(up) >= Math.abs(wide)) {
      o.vh = s.vh * t; o.h = s.h * t
      if (up > 0) { o.v = s.v + s.vh * (1 - t); o.ay = (s.ay - 1 + t) / t } else o.ay = s.ay / t
    } else {
      o.uw = s.uw * t; o.w = s.w * t
      if (wide > 0) { o.u = s.u + s.uw * (1 - t); o.ax = (s.ax - 1 + t) / t } else o.ax = s.ax / t
    }
    p.sprite(o, x, y, sx * mx, sy * my, th, a)
  }

  /** Two eyes. The face shifts over the ball as it looks about, and stretches with it, but stays upright. */
  private face(p: Painter, set: BallSet, b: Ball, x: number, y: number, size: number, a: number): void {
    const q = this.q, e = q.along - q.across, xx = q.across + e * q.ax * q.ax, xy = e * q.ax * q.ay, yy = q.across + e * q.ay * q.ay
    const mood: Mood = this.mood === 'calm' && b.mode === 'seek' ? 'set' : this.mood
    let kind: EyeKind = b.down ? 'dizzy' : mood === 'calm' ? (this.blink > 0 ? 'shut' : b.restT > 9 && this.glance <= 0 ? 'half' : 'calm') : mood
    if (b.down && this.wake > 0.6 && this.step % 14 < 3) kind = 'half'
    const eyes = set.eyes[kind], n = kind === 'dizzy' ? Math.floor(this.t * 7) : Math.floor(this.t * 8)
    const gap = 8.6 * (1 - 0.17 * Math.abs(this.lx)), fx = this.lx * 6.2, fy = this.ly * 5.2 - 1.8, sx = lerp(1, xx, 0.75) * size, sy = lerp(1, yy, 0.75) * size
    for (let i = -1; i <= 1; i += 2) {
      const near = 1 + 0.13 * i * this.lx, ex = (fx + gap * i) * size, ey = (fy + i * this.lx * this.ly * 1.5) * size
      const px = x + ex * xx + ey * xy, py = y + ex * xy + ey * yy
      p.sprite(eyes[n % eyes.length]!, px, py, sx * near * (i < 0 ? 1 : -1), sy * near, 0, a)
      if (kind === 'calm' || kind === 'wide' || kind === 'set' || kind === 'half') {
        const low = kind === 'set' ? 1.8 : kind === 'half' ? 2.2 : 0, small = kind === 'wide' ? 0.72 : 1
        p.sprite(set.pupil[n % 2]!, px + this.lx * 2.5 * size, py + (this.ly * (low ? 1.6 : 3.2) + low) * size, sx * small * near, sy * small * near, 0, a)
      }
    }
  }

  /** What is worn around it: drawn after both balls. */
  around(p: Painter, m: Marks, b: Ball): void {
    const { x, y } = this, r = b.r, n = Math.floor(this.t * 12)
    if (b.parryT > 0) {
      const t = clamp01(b.parryT / Math.max(0.01, Rules.parryWindow)), out = reach(b), k = out / ENSO, turn = n * 1.9
      p.sprite(m.enso[n % 3]!, x, y, k, k, turn, 1, C.parry)
      const g = lerp(r + 3, out - 4, t) / ENSO
      p.sprite(m.ensoThin[n % 2]!, x, y, g, g, -turn, 1, C.parry)
    }
    if (b.down) {
      // Twelve strokes round it; they turn green one by one.
      for (let i = 0; i < 12; i++) {
        const t = -TAU / 4 + (i / 12) * TAU, on = this.wake * 12 > i + 0.2
        p.sprite(m.tick[(i + (on ? n >> 1 : 0)) % 3]!, x + Math.cos(t) * (r + 13), y + Math.sin(t) * (r + 13), on ? 1.15 : 0.75, on ? 1.15 : 0.75, t + TAU / 4, on ? 1 : 0.6, on ? C.good : C.inkLight)
      }
      return
    }
    if (this.pips > 0.02) {
      const c = b.maxHp, gap = Math.min(0.32, 1.7 / c), low = b.hp === 1 && c > 1 ? 0.5 + 0.5 * Math.sin(this.t * 9) : 0, o = r + 14 - (1 - this.pips) * 8
      for (let i = 0; i < c; i++) {
        const t = -TAU / 4 + (i - (c - 1) / 2) * gap, on = i < b.hp, gone = !on && this.lost > 0 && i < b.hp + this.lostN
        const px = x + Math.cos(t) * o, py = y + Math.sin(t) * o, turn = t + TAU / 4
        if (on) { const s = 1 + (this.gain > 0 && i === b.hp - 1 ? this.gain * 1.6 : 0) + low * 0.3; p.sprite(m.pip[(i + (n >> 2)) % 3]!, px, py, s, s, turn, this.pips, C.good) }
        else if (gone) { const k = 1 - this.lost / 0.9; p.sprite(m.pip[i % 3]!, px, py - k * 16, 1.3, 1.3, turn + k * 2, clamp01(this.lost * 4), C.danger) }
        else p.sprite(m.pipGone[i % 2]!, px, py, 1, 1, turn, this.pips * 0.8)
      }
    }
    if (Move.limit === 'stock') for (let i = 0; i < 3; i++) {
      const t = TAU / 4 + (1 - i) * 0.4
      p.sprite(i < b.charges ? m.hop[i % 2]! : m.pipGone[i % 2]!, x + Math.cos(t) * (r + 12), y + Math.sin(t) * (r + 12), 1, 1, i < b.charges ? t + TAU / 4 : t, 1, b.id === 0 ? C.ink : 0xffffff)
    }
  }
}
