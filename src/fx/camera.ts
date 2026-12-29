// Keeps both balls and whatever is about to hurt them on screen without ever jumping.
//
// It works out where it would like to be, lets small changes of that wish pass unanswered (the dead
// zone), and follows the rest with springs that are solved exactly, so the motion is the same at any
// frame rate. Shake is added on top at the very end and never feeds back into the framing.

import type { View } from '../gfx/api.ts'
import { settings } from '../settings.ts'
import { VIEW_H, other, type BallId, type SimEvent, type World } from '../sim/types.ts'
import { define, num } from '../tuning.ts'
import { clamp, clamp01, creep, Follow, lerp, noise, Recoil, smooth, towards } from './ease.ts'

export const Cam = define('Camera', {
  calm: num(1, 0.6, 1.6, 0.02, 'Zoom when calm', 'Higher is closer'),
  fight: num(0.86, 0.5, 1.4, 0.02, 'Zoom in a fight'),
  least: num(0.56, 0.3, 1, 0.02, 'Farthest zoom', 'When the balls are too far apart even for this, it stays with the one that acted last'),
  speed: num(0.14, 0, 0.4, 0.01, 'Zoom out at speed', 'Share it widens when a ball flies at full speed'),
  margin: num(230, 60, 450, 10, 'Room around the balls', 'World pixels kept free on each side when the balls are apart'),
  follow: num(0.42, 0.05, 1.5, 0.01, 'Follow time', 'Seconds to catch up. Lower is tighter'),
  hurry: num(0.17, 0.03, 0.6, 0.01, 'Follow time near the edge', 'Used as a ball gets close to leaving the screen'),
  fastest: num(2300, 500, 8000, 100, 'Fastest camera', 'World pixels a second. Keeps it gentle when a ball is put back after a fall'),
  out: num(0.4, 0.05, 2, 0.05, 'Zoom out time'),
  in: num(1.5, 0.2, 5, 0.1, 'Zoom in time', 'Slow, so the picture does not pump during a rally'),
  wait: num(0.8, 0, 3, 0.1, 'Wait before zooming in'),
  deadX: num(46, 0, 200, 2, 'Still zone, sideways', 'Movement smaller than this leaves the camera alone'),
  deadY: num(38, 0, 200, 2, 'Still zone, up and down'),
  hold: num(215, 0, 500, 5, 'Jump height ignored', 'A ball may rise this far above its last floor before the camera goes along'),
  lift: num(150, -200, 300, 5, 'Look above the balls', 'Leaves more air than ground on screen'),
  ahead: num(0.26, 0, 1, 0.02, 'Look ahead', 'Seconds of the pair\'s movement'),
  aheadMost: num(190, 0, 500, 10, 'Look ahead at most'),
  threat: num(0.34, 0, 1, 0.02, 'Lean towards threats'),
  threatRange: num(820, 200, 2000, 20, 'How near a threat counts'),
  shake: num(26, 0, 100, 1, 'Shake distance', 'At the very strongest; most hits use a small part of it'),
  roll: num(0.022, 0, 0.1, 0.002, 'Shake tilt'),
  shakeSpeed: num(15, 2, 40, 1, 'Shake speed'),
  settle: num(1.7, 0.3, 5, 0.1, 'Shake fades', 'Share of the shake lost each second'),
  kick: num(1, 0, 3, 0.05, 'Hit kick', 'How far a hit pushes the picture along its direction'),
  punch: num(1, 0, 3, 0.05, 'Zoom kick', 'Wider on a fast launch; closer for a blink on a clash, a kill and a parry'),
  held: num(0.1, 0, 0.4, 0.01, 'Wider while time stands still', 'Leaves room to plan'),
  slowIn: num(0.035, 0, 0.2, 0.005, 'Closer in slow motion'),
})

/** A narrow screen shows more world, or it would see little more than the balls themselves. */
const narrow = (aspect: number): number => Math.sqrt(clamp(aspect / 1.5, 0.3, 1))

export class Camera {
  view: View = { x: 0, y: 0, zoom: 1, roll: 0, w: 1600, h: VIEW_H }

  private x = new Follow()
  private y = new Follow()
  private zoom = new Follow()
  private aheadX = new Follow()
  private aheadY = new Follow()
  private leanX = new Follow()
  private leanY = new Follow()
  private share = new Follow() // which ball it frames: 0 Ink, 1 Chalk, 0.5 both
  private aimX = 0
  private aimY = 0
  private goal = 1 // the zoom it has decided on
  private wait = 0
  private floor: [number, number] = [0, 0] // the height each ball is framed at, see anchor()
  private apart = false
  private active: BallId = 0
  private activeT = 9
  private aspect = 16 / 9
  private t = 0
  private trauma = 0
  private kickX = new Recoil()
  private kickY = new Recoil()
  private wide = new Recoil()
  private slowT = 0
  private fresh = true

  /** Goes straight to where it belongs: when a room opens and after a retry. */
  snap(w: World): void {
    this.fresh = true
    this.trauma = 0
    this.kickX.set(); this.kickY.set(); this.wide.set()
    this.update(w, 0, this.aspect)
  }

  event(e: SimEvent, w: World): void {
    switch (e.type) {
      case 'jump': case 'seek': this.act(e.ball); break
      case 'launch':
        this.act(e.ball)
        this.hit(0.1 + 0.2 * e.power + Math.min(e.rally, 10) * 0.008, e.dx, e.dy, 5 + 13 * e.power, e.x, e.y)
        this.wide.v += Cam.punch * (0.15 + 0.6 * e.power)
        break
      case 'clash':
        this.hit(e.hits ? 0.75 : 0.5, 0, 1, e.hits ? 14 : 8, e.x, e.y)
        this.wide.v -= Cam.punch * (e.hits ? 1.9 : 1.2)
        break
      case 'bounce': if (e.hot && e.speed > 500) this.hit(0.04 + e.speed * 0.00003, -e.nx, -e.ny, e.speed * 0.0035, e.x, e.y); break
      case 'land': if (e.speed > 900) this.hit(0.05, 0, 1, (e.speed - 700) * 0.006, e.x, e.y); break
      case 'hit': this.hit(e.clash ? 0.15 : 0.12 + 0.26 * e.size + (e.weak ? 0.1 : 0), e.dx, e.dy, 4 + 13 * e.size, e.x, e.y); break
      case 'armor': this.hit(0.14, e.dx, e.dy, 7, e.x, e.y); break
      case 'kill': this.hit(e.last ? 0.75 : 0.32 + 0.3 * e.overkill, e.dx, e.dy, 13 + 13 * e.overkill, e.x, e.y); this.wide.v -= Cam.punch * (e.last ? 2 : 0.7 + 0.7 * e.overkill); break
      case 'parry': this.act(e.ball); this.hit(e.perfect ? 0.34 : 0.1, e.dx, e.dy, e.perfect ? 17 : 5, e.x, e.y); if (e.perfect) this.wide.v -= Cam.punch * 1.4; break
      case 'hurt': this.hit(0.5, e.dx, e.dy, 17, e.x, e.y); break
      case 'down': this.hit(0.5, 0, 1, 12, e.x, e.y); break
      case 'attack': if (e.kind === 'shell') this.hit(0.34, 0, 1, 11, e.x, e.y); break
      case 'crate': this.hit(0.14, e.dx, e.dy, 6, e.x, e.y); break
      case 'bell': this.hit(0.1, e.dx, e.dy, 5, e.x, e.y); break
      case 'blocked': this.hit(0.06, 0, 0, 0, e.x, e.y); break
      case 'fall': this.hit(0.22, 0, 1, 6, e.x, w.bounds.y1); break
      case 'move':
        if (e.ball !== -1) this.act(e.ball)
        if (e.name === 'shock') { this.hit(0.45, 0, 1, 16, e.x, e.y); this.wide.v -= Cam.punch } else if (e.name === 'whirl') { this.hit(0.5, 0, 1, 8, e.x, e.y); this.wide.v -= Cam.punch * 1.6 } else if (e.name === 'release') { this.hit(0.3, e.dx, e.dy, 18, e.x, e.y); this.wide.v += Cam.punch * 0.8 } else this.hit(0.12, e.dx, e.dy, 8, e.x, e.y)
        break
      case 'retry': this.snap(w); break
    }
  }

  private act(b: BallId): void {
    // Two balls far apart may take turns quickly; following each press would swing the picture about.
    if (b !== this.active && this.activeT < 0.7) return
    if (b !== this.active) this.activeT = 0
    this.active = b
  }

  private hit(trauma: number, dx: number, dy: number, px: number, x: number, y: number): void {
    const v = this.view
    const off = Math.max(Math.abs(x - v.x) / (v.w * 0.5), Math.abs(y - v.y) / (v.h * 0.5))
    const near = 1 - 0.75 * smooth(1, 2, off)
    // Each knock adds less the more it shakes already, so a busy fight does not end in constant shaking.
    this.trauma = Math.min(1, this.trauma + trauma * near * (1 - this.trauma * 0.6))
    const push = px * near * Cam.kick * 46 // speed that makes the recoil travel about px
    this.kickX.v = clamp(this.kickX.v + dx * push, -1300, 1300)
    this.kickY.v = clamp(this.kickY.v + dy * push, -1300, 1300)
  }

  update(w: World, dt: number, aspect: number): void {
    dt = clamp(dt, 0, 0.1)
    this.aspect = aspect = clamp(aspect, 0.3, 5)
    const first = this.fresh, bal = w.balls, fw = VIEW_H * aspect, slim = narrow(aspect)
    this.fresh = false
    if (first) { this.aheadX.set(0); this.aheadY.set(0); this.leanX.set(0); this.leanY.set(0) }
    this.activeT += dt
    for (const b of bal) this.floor[b.id] = this.anchor(b.id, b.y, b.grounded, first)

    // --- which ball, or both
    const [a, c] = bal
    const least = Math.min(Cam.least, Cam.calm) * slim, mx = Math.min(Cam.margin, fw * 0.2), my = Math.min(Cam.margin * 0.72, 220)
    const gapX = Math.abs(a.x - c.x), gapY = Math.abs(a.y - c.y)
    const both = Math.min((fw - 2 * mx) / Math.max(gapX, 1), (VIEW_H - 2 * my) / Math.max(gapY, 1))
    if (both < least * 0.96) this.apart = true
    else if (both > least * 1.1) this.apart = false
    const share = this.apart ? this.active : 0.5
    if (first) this.share.set(share)
    const s = clamp01(this.share.step(share, 0.55, dt))
    const cx = lerp(a.x, c.x, s), cy = lerp(this.floor[0], this.floor[1], s) - Cam.lift

    // --- where the pair is going. A striker flying home says nothing about that, so it does not count.
    let vx = 0, vy = 0, fast = 0
    for (const b of bal) {
      if (b.mode === 'seek') continue
      const part = b.id === 0 ? 1 - s : s
      vx += b.vx * part
      vy += b.vy * part
      fast = Math.max(fast, Math.hypot(b.vx, b.vy) * Math.min(1, part * 2))
    }
    const most = Math.min(Cam.aheadMost, fw * 0.16)
    const ax = this.aheadX.step(clamp(vx * Cam.ahead, -most, most), 0.75, dt)
    const ay = this.aheadY.step(Math.abs(vy) > 500 ? clamp(vy * Cam.ahead * 0.4, -most * 0.45, most * 0.45) : 0, 0.75, dt)

    // --- threats pull the picture their way and ask for room, more the closer and the angrier they are
    let x0 = Math.min(lerp(a.x, cx, clamp01(s * 2 - 1)), lerp(c.x, cx, clamp01(1 - s * 2)))
    let x1 = Math.max(lerp(a.x, cx, clamp01(s * 2 - 1)), lerp(c.x, cx, clamp01(1 - s * 2)))
    let y0 = Math.min(lerp(a.y, cy, clamp01(s * 2 - 1)), lerp(c.y, cy, clamp01(1 - s * 2)))
    let y1 = Math.max(lerp(a.y, cy, clamp01(s * 2 - 1)), lerp(c.y, cy, clamp01(1 - s * 2)))
    const bw = x1 - x0, bh = y1 - y0
    let sum = 0, px = 0, py = 0
    for (const e of w.enemies) {
      if (e.act === 'dead') continue
      const d = Math.min(Math.hypot(e.x - a.x, e.y - a.y) + (s > 0.5 ? (s - 0.5) * 2e3 : 0), Math.hypot(e.x - c.x, e.y - c.y) + (s < 0.5 ? (0.5 - s) * 2e3 : 0))
      const k = (1 - smooth(Cam.threatRange * 0.45, Cam.threatRange, d)) * (e.act === 'windup' || e.act === 'attack' ? 1 : e.kind === 'dummy' ? 0.15 : 0.55)
      if (k <= 0) continue
      sum += k
      px += (e.x - cx) * k
      py += (e.y - cy) * k
      x0 = Math.min(x0, lerp(x0, e.x - e.r, k)); x1 = Math.max(x1, lerp(x1, e.x + e.r, k))
      y0 = Math.min(y0, lerp(y0, e.y - e.r, k)); y1 = Math.max(y1, lerp(y1, e.y + e.r, k))
    }
    const lean = Cam.threat / (1 + sum), v = this.view
    const lx = this.leanX.step(clamp(px * lean, -v.w * 0.16, v.w * 0.16), 0.9, dt)
    const ly = this.leanY.step(clamp(py * lean, -v.h * 0.12, v.h * 0.12), 0.9, dt)

    // --- zoom
    const base = lerp(Cam.calm, Math.min(Cam.calm, Cam.fight), clamp01(Math.max(w.fight.on ? 1 : 0, sum * 0.6))) * (1 - Cam.speed * smooth(700, 2300, fast)) * (w.held.on ? 1 - Cam.held : 1) * slim
    const forBalls = Math.min((fw - 2 * mx) / Math.max(bw, 1), (VIEW_H - 2 * my) / Math.max(bh, 1))
    const forAll = Math.min((fw - mx) / Math.max(x1 - x0, 1), (VIEW_H - my) / Math.max(y1 - y0, 1))
    const want = clamp(Math.min(base, forBalls, Math.max(forAll, least * 1.12)), least, 3)
    if (first) { this.goal = want; this.wait = 0; this.zoom.set(want) }
    // Out at once, in only after it has been calm for a while: this is what keeps it from pumping.
    if (want < this.goal) { this.goal = want; this.wait = 0 } else if (want > this.goal * 1.05) {
      this.wait += dt
      if (this.wait > Cam.wait) this.goal = towards(this.goal, want, 1.6, dt)
    } else this.wait = Math.max(0, this.wait - dt)
    const z = Math.max(this.zoom.step(this.goal, this.goal < this.zoom.x ? Cam.out : Cam.in, dt), 0.05)

    // --- position
    const wx = cx + ax + lx, wy = cy + ay + ly, dx = Cam.deadX, dy = Cam.deadY
    if (first) { this.aimX = wx; this.aimY = wy }
    this.aimX = clamp(this.aimX, wx - dx, wx + dx)
    this.aimY = clamp(this.aimY, wy - dy, wy + dy)
    let hw = fw / z / 2, hh = VIEW_H / z / 2
    // The closer a ball it cares for is to the edge, the quicker it follows.
    let edge = 0
    for (const b of bal) {
      const part = clamp01((b.id === 0 ? 1 - s : s) * 2)
      edge = Math.max(edge, part * Math.max(Math.abs(b.x - this.x.x) / hw, Math.abs(b.y - this.y.x) / hh))
    }
    const time = lerp(Cam.follow, Math.min(Cam.hurry, Cam.follow), smooth(0.62, 0.95, edge))
    const gx = keep(this.aimX, hw, w.bounds.x0, w.bounds.x1), gy = keep(this.aimY, hh, w.bounds.y0, w.bounds.y1)
    if (first) { this.x.set(gx); this.y.set(gy) }
    const reach = Cam.fastest * time // a goal no farther than this never makes it go faster than that
    this.x.step(this.x.x + clamp(gx - this.x.x, -reach, reach), time, dt)
    this.y.step(this.y.x + clamp(gy - this.y.x, -reach, reach), time, dt)

    // --- on top: the widening kick, slow motion, shake. All in real time, so hitstop does not stop them.
    this.t += dt
    this.slowT = creep(this.slowT, w.slow.t > 0 && w.slow.scale < 0.95 ? 1 : 0, dt * 5)
    const punch = clamp(this.wide.step(11, 0.55, dt), -0.075, 0.1) * lerp(0.35, 1, settings.shake)
    const zoom = z * (1 - punch) * (1 + Cam.slowIn * smooth(0, 1, this.slowT))
    hw = fw / zoom / 2; hh = VIEW_H / zoom / 2
    const x = keep(this.x.x, hw, w.bounds.x0, w.bounds.x1), y = keep(this.y.x, hh, w.bounds.y0, w.bounds.y1)

    this.trauma = Math.max(0, this.trauma - Cam.settle * dt * (0.35 + 0.65 * this.trauma))
    const k = this.trauma * this.trauma * settings.shake, at = this.t * Cam.shakeSpeed
    const rx = this.kickX.step(27, 0.5, dt) * settings.shake, ry = this.kickY.step(27, 0.5, dt) * settings.shake
    v.zoom = zoom
    v.w = hw * 2
    v.h = hh * 2
    v.x = x + (noise(at, 1) * Cam.shake * k + rx) / zoom
    v.y = y + (noise(at, 2) * Cam.shake * k + ry) / zoom
    v.roll = noise(at * 0.8, 3) * Cam.roll * k
  }

  /** The ball that is out of the frame on purpose because the two are too far apart, or -1. */
  get left(): BallId | -1 { return this.apart ? other(this.active) : -1 }

  /**
   * The height a ball is framed at. On the ground that is its own height. In the air it stays at the
   * last floor until the ball rises higher than a jump goes or drops below it, so hopping about
   * leaves the picture still. It changes without steps except on landing, which the spring rounds off.
   */
  private anchor(i: BallId, y: number, grounded: boolean, first: boolean): number {
    if (first || grounded) return y
    return clamp(this.floor[i], y, y + Cam.hold)
  }
}

/** Keeps the picture inside the room, or in its middle when the room is smaller than the picture. */
function keep(x: number, half: number, lo: number, hi: number): number {
  return hi - lo <= half * 2 ? (lo + hi) / 2 : clamp(x, lo + half, hi - half)
}
