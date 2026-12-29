// The knobs of how things look and wobble, and the small sums shared by everything that is drawn.

import { define, num } from '../tuning.ts'

export const Look = define('Rubber look', {
  stretch: num(0.22, 0, 0.6, 0.01, 'Stretch at speed', 'How long a struck or launched ball gets'),
  squash: num(0.36, 0, 0.6, 0.01, 'Squash on impact', 'How flat a ball gets when it is hit or lands hard'),
  wobble: num(5.6, 1, 15, 0.1, 'Wobbles a second'),
  damp: num(0.17, 0.02, 1, 0.01, 'Wobble dies down', 'Low rings for long like jelly, 1 does not ring at all'),
  jelly: num(0.075, 0, 0.2, 0.005, 'Jelly ripple after a launch'),
  hold: num(0.12, 0, 1, 0.02, 'Wobble speed during a freeze', '0 holds the squashed pose for the whole hitstop'),
})

export const TAU = Math.PI * 2
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** Moves towards a goal by the same share each second whatever the frame rate. */
export const ease = (v: number, goal: number, rate: number, dt: number): number => goal + (v - goal) * Math.exp(-rate * dt)
export const smooth = (t: number): number => { const k = clamp01(t); return k * k * (3 - 2 * k) }
/** 0 to 1 with a small overshoot, for things that pop into being. */
export const pop = (t: number): number => { const k = clamp01(t) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k }

/**
 * Squash and stretch as a spring. The two numbers are a stretch along x and along the diagonal, which
 * lets pushes from any direction add up without the shape ever jumping round. Growing one way always
 * shrinks the other by the same factor, so the volume stays.
 */
export class Squish {
  a = 0; b = 0
  private va = 0; private vb = 0
  private ta = 0; private tb = 0
  // Worked out by settle(): direction of the long axis, and the scale along and across it.
  ax = 1; ay = 0; along = 1; across = 1

  /** The shape it wants to have: k along the direction x, y. Negative squashes. */
  aim(x: number, y: number, k: number): void { this.ta = k * (x * x - y * y); this.tb = k * 2 * x * y }

  /** A knock: k is about how far it will go, negative squashes along x, y. */
  knock(x: number, y: number, k: number): void {
    const c = k * (x * x - y * y), s = k * 2 * x * y, w = TAU * Look.wobble
    this.a += c * 0.55; this.b += s * 0.55
    this.va += c * 0.6 * w; this.vb += s * 0.6 * w
  }

  /** Straight into a pose, for the first frame of a big hit. */
  set(x: number, y: number, k: number): void { this.a = k * (x * x - y * y); this.b = k * 2 * x * y; this.va = this.vb = 0 }

  step(dt: number, stiff = 1, damp = Look.damp): void {
    const w = TAU * Look.wobble * stiff, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n
    for (let i = 0; i < n; i++) {
      this.va += ((this.ta - this.a) * w * w - this.va * 2 * damp * w) * h
      this.vb += ((this.tb - this.b) * w * w - this.vb * 2 * damp * w) * h
      this.a += this.va * h; this.b += this.vb * h
    }
    this.settle()
  }

  private settle(): void {
    const k = Math.hypot(this.a, this.b), t = Math.atan2(this.b, this.a) / 2, e = Math.exp(Math.min(k, 0.55))
    this.ax = Math.cos(t); this.ay = Math.sin(t); this.along = e; this.across = 1 / e
  }

  /** How far a stretched circle of radius 1 reaches in a direction. */
  reach(x: number, y: number): number { return Math.hypot((x * this.ax + y * this.ay) * this.along, (y * this.ax - x * this.ay) * this.across) }

  clear(): void { this.a = this.b = this.va = this.vb = this.ta = this.tb = 0; this.settle() }
}
