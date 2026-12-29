// Small maths shared by the camera, the effects and the HUD. Nothing here allocates per call.

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smooth = (lo: number, hi: number, v: number): number => {
  const t = clamp01((v - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}
export const outCubic = (t: number): number => 1 - (1 - t) ** 3
export const outQuint = (t: number): number => 1 - (1 - t) ** 5
/** Overshoots a little and comes back: for things that pop. */
export const outBack = (t: number, over = 1.9): number => 1 + (over + 1) * (t - 1) ** 3 + over * (t - 1) ** 2
/** Goes towards a goal by the same share per second at any frame rate. */
export const towards = (v: number, goal: number, rate: number, dt: number): number => goal + (v - goal) * Math.exp(-rate * dt)
/** Goes towards a goal by at most `step`. */
export const creep = (v: number, goal: number, step: number): number => (Math.abs(goal - v) <= step ? goal : v + Math.sign(goal - v) * step)

export function mix(a: number, b: number, t: number): number {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, t), g = lerp((a >> 8) & 255, (b >> 8) & 255, t), l = lerp(a & 255, b & 255, t)
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(l)
}

// The effects have their own dice, so they can never disturb the simulation's.
let seed = 0x9e3779b9
/** 0..1 */
export function rnd(): number {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
  return (seed >>> 0) / 4294967296
}
/** -1..1 */
export const rnds = (): number => rnd() * 2 - 1
export const between = (a: number, b: number): number => a + (b - a) * rnd()

/** Smooth noise, -1..1, one independent line per `lane`. */
export function noise(t: number, lane: number): number {
  const i = Math.floor(t), f = t - i, s = f * f * f * (f * (f * 6 - 15) + 10)
  return lerp(hash(i, lane), hash(i + 1, lane), s)
}
function hash(i: number, lane: number): number {
  let h = Math.imul(i ^ (lane * 0x27d4eb2d), 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 2147483648 - 1
}

/**
 * Follows a goal without overshooting. Solved exactly rather than stepped, so the way it moves is
 * the same at 30 and at 240 frames a second. `time` is roughly how long it takes to arrive.
 */
export class Follow {
  x = 0
  v = 0
  set(x: number): void { this.x = x; this.v = 0 }
  step(goal: number, time: number, dt: number): number {
    const w = 2 / Math.max(time, 0.001), j0 = this.x - goal, j1 = this.v + w * j0, e = Math.exp(-w * dt)
    this.x = goal + (j0 + j1 * dt) * e
    this.v = (this.v - w * j1 * dt) * e
    return this.x
  }
}

/** Is pushed and swings back to 0, also solved exactly. `ring` below 1 lets it swing past once or twice. */
export class Recoil {
  x = 0
  v = 0
  set(): void { this.x = this.v = 0 }
  step(freq: number, ring: number, dt: number): number {
    const wd = freq * Math.sqrt(1 - ring * ring), e = Math.exp(-ring * freq * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt)
    const k = (this.v + ring * freq * this.x) / wd, x = this.x
    this.x = e * (x * c + k * s)
    this.v = -ring * freq * this.x + e * wd * (k * c - x * s)
    return this.x
  }
}
