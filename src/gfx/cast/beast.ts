// One living beast: keeps the springs and moods that only exist for the eye, and draws the warnings
// that say what it is about to do. How it looks is in beasts.ts.

import { C } from '../../palette.ts'
import { settings } from '../../settings.ts'
import { clearPath } from '../../sim/collide.ts'
import { weakSpot } from '../../sim/enemies.ts'
import type { Enemy, EnemyKind, SimEvent, World } from '../../sim/types.ts'
import type { Painter, Sprite } from '../api.ts'
import { Squish, TAU, clamp, clamp01, ease, lerp, pop, smooth } from '../look.ts'
import { pose, type Beasts, type Mood } from './beasts.ts'
import { EDGE, RING_TIGHT, RING_WIDE, type Marks } from './marks.ts'
import type { Rig } from './rig.ts'

const TOP: Record<EnemyKind, number> = { dummy: 54, spitter: 46, ram: 54, shell: 60, wisp: 52, dredger: 54, winder: 46, listener: 52, knee: 40, head: 60 } // from the middle to above its head

export class BeastActor {
  readonly q = new Squish()
  seen = 0
  x = 0; y = 0
  private t = Math.random() * 9
  private step = -1; private act = ''
  private turn = 0; private vturn = 0 // rocking after a hit
  private ox = 0; private oy = 0; private vox = 0; private voy = 0 // pushed off its place by a hit
  private flash = 0; private hurt = 0
  private ghost = -1; private barT = 0; private wait = 0; private bar = 0
  private walk = 0; private lastX = 0; private pace = 0
  private open = 0; private vopen = 0
  private nextBlink = Math.random() * 4; private blink = 0
  private wind = 0; private hit = 0; private tired = 0; private dizzy = 0; private sleep = 0
  private lx = 0; private ly = 0; private aimX = 1; private aimY = 0
  private spin = 0 // the moth points its head where it dives
  // What the drawing on the paper shows until the next one.
  private readonly m: Mood = { t: 0, k: 0, wind: 0, hit: 0, tired: 0, dizzy: 0, sleep: 0, hurt: 0, open: 0, walk: 0, pace: 0, lookX: 0, lookY: 0, aimX: 1, aimY: 0, blink: false }
  private drawn = 1
  private readonly cut: Sprite = { page: 0, u: 0, v: 0, uw: 0, vh: 0, w: 0, h: 0, ax: 0, ay: 0 }

  reset(e: Enemy): void {
    this.q.clear()
    this.turn = this.vturn = this.ox = this.oy = this.vox = this.voy = this.flash = this.hurt = this.barT = this.bar = this.open = this.vopen = 0
    this.wind = this.hit = this.tired = this.dizzy = this.walk = this.pace = this.spin = 0
    this.sleep = e.ai.awake || e.kind === 'dummy' ? 0 : 1
    this.ghost = -1; this.lastX = e.x; this.x = e.x; this.y = e.y; this.step = -1
    this.aimX = e.face; this.aimY = 0
  }

  event(ev: SimEvent, e: Enemy): void {
    switch (ev.type) {
      case 'hit': case 'kill': {
        const k = ev.type === 'hit' ? ev.size : 1
        this.flash = 2 / 60; this.hurt = 1; this.step = -1
        this.q.knock(ev.dx, ev.dy, -0.18 - 0.28 * k)
        this.vox += ev.dx * (180 + 460 * k); this.voy += ev.dy * (130 + 280 * k)
        this.vturn += (ev.dx || 0.4) * (3 + 7 * k)
        this.barT = 2.6; this.wait = 0.45
        break
      }
      case 'armor': this.q.knock(ev.dx, ev.dy, -0.12); this.vox += ev.dx * 150; this.vturn += ev.dx * 2.4; break
      case 'stagger': this.q.knock(0, 1, -0.28); this.barT = Math.max(this.barT, 1.5); break
      case 'attack': if (ev.dy === 1 && e.kind === 'shell') this.q.knock(0, 1, -0.45); else this.q.knock(ev.dx, ev.dy, 0.34); break
      case 'dodge': this.q.set(ev.dx, ev.dy, 0.42); break
      case 'spawn': this.reset(e); break
    }
  }

  update(w: World, e: Enemy, dt: number): void {
    this.t += dt
    this.q.aim(0, 1, 0)
    this.q.step(dt * (w.freeze > 0 ? 0.25 : 1), 0.9, 0.22)
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, goal = e.kind === 'shell' && e.armor <= 0 ? 1 : 0
    for (let i = 0; i < n; i++) {
      this.vturn += (-this.turn * 260 - this.vturn * 9) * h; this.turn += this.vturn * h
      this.vox += (-this.ox * 620 - this.vox * 26) * h; this.ox += this.vox * h
      this.voy += (-this.oy * 620 - this.voy * 26) * h; this.oy += this.voy * h
      this.vopen += ((goal - this.open) * 420 - this.vopen * 16) * h; this.open += this.vopen * h
    }
    this.turn = clamp(this.turn, -0.7, 0.7)
    this.flash = Math.max(0, this.flash - dt); this.hurt = Math.max(0, this.hurt - dt * 3.2)
    const went = Math.abs(e.x - this.lastX)
    this.lastX = e.x
    if (went < 60) { this.walk += went * 0.05; this.pace = ease(this.pace, dt > 0 ? clamp01(went / dt / 140) : 0, 12, dt) }

    const a = e.act, k = clamp01(e.actT / e.actDur), awake = e.ai.awake || e.kind === 'dummy'
    // Windups come up fast, so that even the first drawing of one looks different.
    this.wind = a === 'windup' ? Math.max(this.wind, smooth(0.25 + k * 1.7)) : ease(this.wind, 0, a === 'attack' ? 40 : 14, dt)
    this.hit = a === 'attack' ? 1 : ease(this.hit, 0, 12, dt)
    this.tired = ease(this.tired, a === 'recover' && !e.ai.flinch ? 1 : 0, 10, dt)
    this.dizzy = ease(this.dizzy, a === 'stagger' ? 1 : 0, 16, dt)
    this.sleep = ease(this.sleep, awake ? 0 : 1, awake ? 14 : 2, dt)

    const [b0, b1] = w.balls, b = Math.hypot(b0.x - e.x, b0.y - e.y) < Math.hypot(b1.x - e.x, b1.y - e.y) ? b0 : b1, l = Math.hypot(b.x - e.x, b.y - e.y) || 1
    this.lx = ease(this.lx, (b.x - e.x) / l, 10, dt); this.ly = ease(this.ly, (b.y - e.y) / l, 10, dt)
    if (a === 'windup' || a === 'attack') {
      const dx = e.aimX - e.x, dy = e.aimY - e.y, d = Math.hypot(dx, dy)
      if (d > 30 || a === 'windup') { this.aimX = ease(this.aimX, dx / (d || 1), 26, dt); this.aimY = ease(this.aimY, dy / (d || 1), 26, dt) }
    }
    if (e.kind === 'wisp') {
      const want = a === 'attack' || (a === 'windup' && k > 0.35) ? angle(Math.atan2(this.aimY, this.aimX) + Math.PI / 2) : 0
      this.spin += angle(want - this.spin) * (1 - Math.exp(-(a === 'attack' ? 40 : 11) * dt))
    }

    if (this.ghost < 0) this.ghost = e.hp
    this.wait -= dt
    if (this.wait <= 0) this.ghost = Math.max(e.hp, ease(this.ghost, e.hp, 7, dt) - e.maxHp * 0.02 * dt)
    if (e.hp > this.ghost) this.ghost = e.hp
    this.barT -= dt
    this.bar = ease(this.bar, this.barT > 0 && a !== 'dead' ? 1 : 0, this.barT > 0 ? 24 : 6, dt)
    this.nextBlink -= dt
    if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 1.5 + Math.random() * 4 }
    this.blink = Math.max(0, this.blink - dt)

    // The next drawing: twelve a second, and at once whenever it starts something new.
    const step = Math.floor(this.t * 12)
    if (step === this.step && a === this.act) return
    this.step = step; this.act = a
    const m = this.m, f = e.face
    m.t = step / 12; m.k = k
    m.wind = this.wind; m.hit = this.hit; m.tired = this.tired; m.dizzy = this.dizzy; m.sleep = this.sleep; m.hurt = this.hurt
    m.open = this.open; m.walk = this.walk; m.pace = this.pace; m.blink = this.blink > 0
    m.lookX = this.lx * f; m.lookY = this.ly; m.aimX = this.aimX * f; m.aimY = this.aimY
    this.drawn = a === 'spawn' ? k : 1
  }

  draw(p: Painter, g: Rig, art: Beasts, marks: Marks, e: Enemy, a: number, impact: boolean): void {
    if (e.act === 'dead') return // the effects tear it into strokes
    const m = this.m, r = e.r, flies = e.kind === 'wisp' || e.ai.air === 1
    let x = this.x = e.px + (e.x - e.px) * a + this.ox, y = this.y = e.py + (e.y - e.py) * a + this.oy
    let turn = this.turn * (e.kind === 'dummy' ? 1.5 : 0.7) + this.spin, sx = 1, sy = 1
    // A last tremble before it goes, so the moment itself can be read from the body.
    if (e.act === 'windup' && m.k > 0.5) x += (Math.floor(this.t * 24) % 2 ? 1 : -1) * 2.6 * (m.k - 0.4)
    if (e.act === 'stagger') turn += Math.sin(m.t * 11) * 0.09
    if (e.kind === 'shell') {
      const air = m.hit > 0.5 && !e.grounded
      sy *= 1 - 0.17 * m.wind + (air ? 0.1 : 0); sx *= 1 + 0.09 * m.wind - (air ? 0.06 : 0)
      if (air) turn += e.face * clamp(e.vy / 1100, -0.35, 0.35)
    } else if (e.kind === 'ram') { sx *= 1 - 0.1 * m.wind + 0.12 * m.hit; sy *= 1 + 0.03 * m.wind - 0.08 * m.hit }
    else if (e.kind === 'spitter') { sx *= 1 + 0.05 * m.wind; sy *= 1 - 0.03 * m.wind }
    else if (e.kind === 'wisp') { sx *= 1 - 0.12 * m.hit; sy *= 1 + 0.16 * m.hit - 0.06 * m.wind; y += Math.sin(this.t * 2.6) * 1.5 }

    g.boil = Math.floor(this.t * 8)
    g.alpha = 1; g.tint = impact ? 0x000000 : 0xffffff; g.flash = !impact && this.flash > 0 ? settings.flash : 0
    g.drawn = this.drawn
    if (this.drawn < 0.7) { const k = this.drawn; p.sprite(marks.scrawl[this.step % 3]!, x, y, r / 34, r / 34, k * 0.4, clamp01(k * 8) * clamp01((0.7 - k) * 5)) }
    g.begin(p, x, y, e.face, turn, sx, sy, this.q, flies ? 0 : r)
    pose(g, art, e, m)
    g.drawn = 1; g.tint = 0xffffff; g.flash = 0
  }

  // --- warnings, under everything ----------------------------------------------------------

  /** Where the attack is going: yellow while it still aims, red and closed in once it is fixed. */
  under(p: Painter, m: Marks, w: World, e: Enemy): void {
    const wind = e.act === 'windup', hit = e.act === 'attack'
    if ((!wind && !hit) || e.kind === 'dummy') return
    const k = clamp01(e.actT / e.actDur), fixed = hit || e.ai.locked === 1, n = Math.floor(this.t * 12), boil = Math.floor(this.t * 8)
    const color = fixed ? C.danger : C.warn, a = wind ? smooth(k * 6) : 1 - smooth(k * 1.2)
    if (e.kind === 'shell') {
      const on = wind ? a : 1, s = fixed ? 1 : 0.94 + 0.05 * Math.sin(k * 30)
      p.sprite(m.dome[boil % 2]!, e.aimX, e.aimY, s, s * (hit ? 1 : 0.35 + 0.65 * smooth(k * 1.4)), 0, on, color)
      // The way it will come: dashes along a jump.
      if (wind) for (let i = 1; i < 9; i++) {
        const t = i / 9, u = t + 0.02, x = lerp(e.x, e.aimX, t), y = lerp(e.y, e.aimY - e.r, t) - 272 * t * (1 - t)
        p.sprite(m.hop[(i + boil) % 2]!, x, y, 1, 1, Math.atan2(lerp(e.y, e.aimY - e.r, u) - 272 * u * (1 - u) - y, lerp(e.x, e.aimX, u) - x), a * clamp01(k * 16 - i), color)
      }
      return
    }
    let dx = e.aimX - e.x, dy = e.aimY - e.y, len = Math.hypot(dx, dy) || 1
    dx /= len; dy /= len
    let half = e.r * 0.72
    const from = e.r * 1.35
    if (e.kind === 'spitter') { half = 13; if (hit) return; len = this.sight(w, e, dx, dy) } else if (e.kind === 'wisp') len += 110
    if (len < from + 20) return
    const turn = Math.atan2(dy, dx), nx = -dy, ny = dx
    // Two long crayon lines say exactly how wide it is; they draw themselves outward.
    const reachTo = lerp(from, len, wind ? smooth(k * 3.5) : 1), s = fixed ? 1 : 0.7
    for (let i = -1; i <= 1; i += 2) for (let d = from, j = 0; d < reachTo - 4; d += EDGE, j++) {
      const l = Math.min(EDGE, reachTo - d), cx = e.x + dx * (d + l / 2) + nx * half * i, cy = e.y + dy * (d + l / 2) + ny * half * i
      p.sprite(m.edge[(j + boil + i + 1) % 3]!, cx, cy, l / EDGE, s, turn, a * (fixed ? 1 : 0.75), color)
    }
    const gap = 58, move = (n * (fixed ? 22 : 10)) % gap, c = clamp(half / 17, 0.62, 1.15)
    for (let d = from + move, j = 0; d < reachTo - 14; d += gap, j++) {
      p.sprite(m.chevron[(j + n) % 3]!, e.x + dx * d, e.y + dy * d, c, c, turn, a * clamp01((d - from + 20) / 40), color)
    }
    if (wind) p.sprite(m.spot[boil % 2]!, e.kind === 'spitter' ? e.aimX : e.x + dx * len, e.kind === 'spitter' ? e.aimY : e.y + dy * len, 1.35 - 0.4 * k, 1.35 - 0.4 * k, 0, a, color)
  }

  private sightAt = -1; private sightLen = 0
  /** How far its shot would fly. Looked up only now and then, as walls do not move. */
  private sight(w: World, e: Enemy, dx: number, dy: number): number {
    if (Math.abs(this.t - this.sightAt) < 0.05) return this.sightLen
    this.sightAt = this.t
    let lo = 0, hi = 900
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (clearPath(w.solids, e.x, e.y, e.x + dx * m, e.y + dy * m, 8)) lo = m; else hi = m }
    return this.sightLen = lo
  }

  // --- warnings, weak spot and health, above everything ---------------------------------------

  over(p: Painter, m: Marks, e: Enemy): void {
    if (e.act === 'dead' || e.act === 'spawn') return
    const { x, y } = this, k = clamp01(e.actT / e.actDur), boil = Math.floor(this.t * 8), n = Math.floor(this.t * 12), hc = settings.highContrast ? 1.25 : 1
    let top = y - (e.ai.air ? 122 : TOP[e.kind])
    const spot = weakSpot(e)
    if (spot && (e.ai.awake || e.act === 'stagger')) {
      // Always there on a back that is always soft, but it only shouts when there is an opening.
      const now = e.act === 'stagger' || e.act === 'recover' || e.kind === 'spitter' || (e.kind === 'shell' && e.armor <= 0), s = (now ? 0.92 : 0.5) * (1 + 0.16 * Math.sin(this.t * 9)) * hc
      p.sprite(m.cross[boil % 3]!, spot.x + x - e.x, spot.y + y - e.y, s, s, 0.08 * Math.sin(this.t * 4), now ? 1 : 0.85, C.weak)
    }
    if (this.bar > 0.02 && e.maxHp > 0) {
      const s = clamp(e.r * 1.9, 46, 80) / 62, by = top
      p.sprite(m.bar[boil % 2]!, x, by, s, s, 0, this.bar)
      if (this.ghost > e.hp + 0.01) this.strip(p, m.barFill[0]!, x, by, s, clamp01(this.ghost / e.maxHp), C.ink, this.bar * 0.7)
      if (e.hp > 0) this.strip(p, m.barFill[boil % 2]!, x, by, s, clamp01(e.hp / e.maxHp), C.danger, this.bar)
      top -= 13
    }
    if (e.act === 'windup') {
      // The ring closes in; when it touches, the attack comes.
      const R = lerp(e.r * 2.8, e.r * 1.25, k), wide = R > 62, set = wide ? m.ringWide : m.ringTight, s = (R / (wide ? RING_WIDE : RING_TIGHT)) * (hc > 1 ? 1.03 : 1)
      p.sprite(set[n % 3]!, x, y, s, s, n * 1.3, smooth(k * 8), C.warn)
      const b = pop(k * 6) * (1 + 0.13 * Math.sin(k * k * 34)) * (e.ai.locked === 1 ? 1.15 : 1) * hc
      p.sprite(m.bang[n % 3]!, x + 2, top - 24, b, b, 0.07 * Math.sin(n * 2.1), 1, C.warn)
    }
    if (e.act === 'stagger') for (let i = 0; i < 3; i++) {
      const t = n * 0.42 + (i * TAU) / 3, s = 0.85 + 0.25 * Math.sin(t)
      p.sprite(m.star[(i + boil) % 3]!, x + Math.cos(t) * e.r * 0.95, top + 8 + Math.sin(t) * 7, s, s, t, 1, C.weak)
    }
  }

  /** The left share t of the health bar's filling. */
  private strip(p: Painter, s: Sprite, x: number, y: number, k: number, t: number, color: number, a: number): void {
    if (t <= 0.01) return
    const o = this.cut
    o.page = s.page; o.u = s.u; o.v = s.v; o.uw = s.uw * t; o.vh = s.vh; o.w = s.w * t; o.h = s.h; o.ax = 0; o.ay = s.ay
    p.sprite(o, x - (s.w * k) / 2, y, k, k, 0, a, color)
  }
}

/** The same direction as an angle between -pi and pi. */
function angle(t: number): number {
  let d = t % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return d
}


