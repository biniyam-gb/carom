// Turns what happens in the game into sound. Which recording belongs to what, how loud and how high.

import type { View } from '../gfx/api.ts'
import { settings } from '../settings.ts'
import type { BallId, EnemyKind, SimEvent, World } from '../sim/types.ts'
import { Mixer, Sound } from './mixer.ts'
import type { SoundName } from './sounds.ts'

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v)
/** Playback speed that raises a recording by so many semitones. */
const up = (semitones: number): number => 2 ** (semitones / 12)
// Ink is the heavier rubber, Chalk the snappier one.
const TONE: [number, number] = [0.89, 1.13]
const ROLL = ['roll ink', 'roll chalk'] as const
const THUMP: [number, number] = [1.12, 0.82]
// The music is in C minor. These are the steps of a scale that cannot clash with it, over two octaves.
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]
const step = (n: number): number => (n < SCALE.length ? SCALE[Math.max(0, n)]! : SCALE[6 + ((n - 6) % 5)]!)
const WEIGHT: Record<EnemyKind, number> = { dummy: 0.45, spitter: 0.35, ram: 0.8, shell: 1, wisp: 0.1, dredger: 0.7, winder: 0.6, listener: 0.1, knee: 1, head: 1 }
const WARN: Partial<Record<EnemyKind, SoundName>> = { spitter: 'warn_spitter', ram: 'warn_ram', shell: 'warn_shell', wisp: 'warn_wisp' }
const ATTACK: Partial<Record<EnemyKind, SoundName>> = { spitter: 'spit', ram: 'charge', shell: 'slam', wisp: 'swoop' }

export class Audio {
  readonly mixer = new Mixer()
  private slow = 1 // sounds that start in slow motion are a little lower
  private heat = 0
  // Where the sound being handled sits. Kept here and reused, so that nothing is created every frame.
  private pan = 0
  private near = 1

  /** Browsers keep sound off until the first press. Call it on every press; it is cheap. */
  unlock(): void { this.mixer.unlock() }
  /** Loads in the background. Anything that is not there yet is simply not heard. */
  load(): Promise<void> { return this.mixer.load() }

  /** Where a sound sits: left or right on the screen, and quieter outside of it. */
  private at(v: View, x: number, y: number): void {
    const dx = (x - v.x) / (v.w / 2 || 1)
    const out = Math.max(0, Math.abs(x - v.x) - v.w / 2, Math.abs(y - v.y) - v.h / 2) / Sound.far
    this.pan = clamp(dx * 0.65, -0.8, 0.8)
    this.near = (1 - 0.18 * Math.min(1, Math.abs(dx))) / (1 + out * out)
  }

  private play(name: SoundName, gain = 1, rate = 1, delay = 0): void {
    this.mixer.play(name, { pan: this.pan, gain: gain * this.near, rate: rate * this.slow, delay })
  }

  event(e: SimEvent, w: World, v: View): void {
    if (!this.mixer.running) return
    try { this.hear(e, w, v) } catch { /* a missing sound must never stop the game */ }
  }

  private hear(e: SimEvent, w: World, v: View): void {
    const m = this.mixer
    if ('x' in e) this.at(v, e.x, e.y)
    else if ('ball' in e) this.at(v, w.balls[e.ball].x, w.balls[e.ball].y)
    else { this.pan = 0; this.near = 1 }
    const tone = 'ball' in e ? TONE[e.ball as BallId] : 1
    switch (e.type) {
      case 'jump': this.play('jump', 1, tone); break
      case 'land':
        if (e.speed < 90) break
        if (e.speed > 900) this.play('land_hard', clamp(e.speed / 1500, 0.6, 1), tone)
        else this.play('land', clamp(e.speed / 800, 0.2, 1), tone * (1.08 - e.speed / 9000))
        break
      case 'seek': this.play('strike', 1, tone); this.play(e.ball === 0 ? 'stroke_ink' : 'stroke_chalk'); break
      case 'launch': {
        // A dry slap that rises with the rally, a thump that grows with power, and a crack on top of strong ones.
        const p = clamp(e.power), climb = up(Math.min(9, Math.max(0, e.rally - 1)) * 0.75)
        this.play('launch', 0.72 + 0.28 * p, tone * climb)
        this.play('launch_low', (0.35 + 0.65 * p) * THUMP[e.ball], (1.12 - 0.17 * p) * (tone + 1) / 2)
        if (p > 0.45 || e.rally > 4) this.play('launch_hot', clamp((p - 0.3) * 1.3 + Math.min(0.3, e.rally * 0.03)), tone * up(Math.min(6, e.rally * 0.5)))
        if (p > 0.8) m.duck(0.35, 0.1)
        break
      }
      case 'clash':
        this.play('clash')
        this.play('launch', 0.8, TONE[0])
        this.play('launch_low', 1, 0.8)
        m.duck(1, 0.45)
        break
      case 'bounce': {
        const s = clamp(e.speed / 1800)
        if (e.speed < 80) break
        this.play('bounce', 0.18 + 0.82 * s, tone * (0.94 + 0.14 * s))
        if (e.hot && s > 0.3) this.play('bounce_hot', s, tone * (1 + Math.min(4, w.balls[e.ball].walls) * 0.05))
        break
      }
      case 'blocked': this.play('blocked', 1, tone); break
      case 'denied': this.play('denied', 1, tone); break
      case 'recharge': this.play('recharge', 1, tone); break
      case 'hit': {
        // Each further enemy of one launch sounds a little higher. chain is 0 for the first.
        const size = clamp(e.size), rate = (1.16 - 0.22 * WEIGHT[e.kind]) * up(Math.min(8, e.chain) * 1.5)
        this.play('hit', 0.55 + 0.45 * size, rate)
        if (size > 0.5 || e.clash) this.play('hit_big', clamp(size + (e.clash ? 0.3 : 0), 0.4, 1), rate)
        if (e.weak) this.play('hit_spot', 1, up(Math.min(8, e.chain) * 1.5))
        if (e.kind === 'dummy') this.play('hit_wood', 0.5 + 0.5 * size, 1)
        if (size > 0.75) m.duck(0.4, 0.1)
        break
      }
      case 'armor': this.play('armor', 1, e.kind === 'shell' ? 0.95 : 1.1); break
      case 'kill': {
        const heavy = WEIGHT[e.kind], over = clamp(e.overkill)
        this.play('kill', 0.8 + 0.2 * heavy, 1.22 - 0.4 * heavy)
        if (over > 0.35 || heavy > 0.7) this.play('kill_big', clamp(0.45 + over * 0.55), 1.1 - 0.2 * heavy)
        this.play('tear', 0.7 + 0.3 * over, 1.15 - 0.3 * heavy, 0.02)
        if (e.last) { this.play('last_kill'); m.duck(1, 0.9) }
        else m.duck(0.4 + 0.4 * over, 0.12)
        break
      }
      case 'stagger': this.play('stagger', 1, 1.15 - 0.3 * WEIGHT[e.kind]); break
      case 'windup': {
        const name = WARN[e.kind]
        if (!name) break
        // The loudest moment is at its end, and that must be when the attack lands.
        m.play(name, { pan: this.pan, gain: this.near * Sound.warnings, fit: e.dur })
        break
      }
      case 'attack': { const name = ATTACK[e.kind]; if (name) this.play(name); break }
      case 'dodge': this.play('dodge', 1, e.kind === 'wisp' ? 1.2 : 1); break
      case 'spawn': this.play('spawn', 1, 1.2 - 0.35 * WEIGHT[e.kind]); break
      case 'shotGone': this.play('shot_gone', 1, e.side === 'player' ? 1.15 : 1); break
      case 'parry':
        if (e.perfect) { this.play('parry_perfect', 1, e.what === 'body' ? up(-3) : 1); this.play('launch_low', 0.6, 1.1); m.duck(1, 0.4) }
        else { this.play('deflect', 1, e.what === 'body' ? 0.9 : 1); m.duck(0.5, 0.12) }
        break
      case 'hurt': this.play('hurt', 1, tone); m.duck(0.7, 0.25); break
      case 'heal': this.play('heal', 1, e.ball === 0 ? 1 : up(3)); break
      case 'down': this.play('down', 1, tone); m.duck(1, 0.7); break
      case 'wake': this.play('wake', 1, tone); break
      case 'fall': this.play('fall', 1, tone); break
      case 'respawn': this.play('respawn', 1, tone); break
      case 'over': this.play('over'); m.duck(1, 1); break
      case 'retry': break
      case 'crate': this.play('crate'); break
      case 'bell': this.play('bell'); m.duck(0.5, 0.5); break
      case 'checkpoint': this.play('checkpoint'); m.duck(0.5, 0.5); break
      case 'fightStart': this.play('fight_start'); m.duck(0.8, 0.6); break
      case 'wave': if (e.n > 1) this.play('wave'); break
      case 'fightEnd': this.play('fight_end'); m.duck(0.9, 1.1); break
      case 'rank': if (e.up) this.play('rank_up', 0.7 + e.rank * 0.05, up(step(Math.max(0, e.rank - 1)) / 2)); else this.play('rank_down'); break
      case 'rally': if (e.count > 1) this.play('note', Sound.notes * clamp(0.3 + e.count * 0.07), up(step(e.count - 2)), 0.03); break
      case 'move': {
        // A launch or a clash is heard with most of these, so they add what is new instead of repeating it.
        const own = e.ball === -1 ? 1 : TONE[e.ball]
        if (e.name === 'stomp') this.play('stomp', 1, own)
        else if (e.name === 'shock') { this.play('shock', 0.8 + Math.min(0.2, e.n * 0.1)); m.duck(0.6, 0.2) }
        else if (e.name === 'skip') this.play('skip', 1, own * up(2 * Math.min(6, Math.max(0, e.n - 1))))
        else if (e.name === 'kick') this.play('kick', 1, own * up(2 * Math.min(4, Math.max(0, e.n - 1))))
        else if (e.name === 'drive') { this.play('drive', 1, own); m.duck(0.4, 0.15) }
        else if (e.name === 'twin') this.play('twin')
        else if (e.name === 'release') { this.play('release', 1, own); m.duck(0.6, 0.2) }
        break
      }
      case 'hold': m.play(e.on ? 'hold_on' : 'hold_off', { bus: 'ui' }); break
      case 'order': m.play(e.on ? 'order' : 'order_off', { bus: 'ui', pan: this.pan * 0.5, rate: tone * (e.what === 'jump' ? 1.12 : 1) }); break
      case 'rallyEnd': if (e.count > 2) this.play('rally_end'); break
    }
  }

  update(w: World, v: View, dt: number, paused: boolean): void {
    const m = this.mixer
    if (!m.running) return
    try {
      const slow = settings.slowMotion && w.slow.t > 0 && w.slow.scale < 0.9
      this.slow = slow ? 0.93 : 1
      const [a, b] = w.balls
      const danger = w.over ? 0 : Math.max(a.down || a.hp <= 1 ? 0.5 : 0, b.down || b.hp <= 1 ? 0.5 : 0) + ((a.down || a.hp <= 1) && (b.down || b.hp <= 1) ? 0.5 : 0)
      const held = w.held.on
      m.levels(paused || held ? 1 : w.over ? 0.95 : slow ? 0.9 : danger * 0.45, held)

      // The balls rolling: higher and louder with speed, silent in the air and while time stands still.
      const still = paused || held || w.freeze > 0 || !!w.over
      for (const ball of w.balls) {
        const speed = Math.abs(ball.vx) + Math.abs(ball.vy) * 0.5, on = !still && ball.grounded && ball.mode !== 'seek' && speed > 25
        this.at(v, ball.x, ball.y)
        m.loop(ROLL[ball.id], 'roll_loop', on ? clamp((speed - 25) / 1000) ** 0.8 * this.near : 0, TONE[ball.id] * (0.62 + Math.min(1.1, speed / 1100)), this.pan, 'effects', 0.04)
      }

      // One loop each is enough for shots and charges: the closest one is what matters.
      let fizz = 0, fizzPan = 0, run = 0, runPan = 0
      if (!still) {
        for (const s of w.shots) {
          if (s.side !== 'enemy') continue
          const near = Math.min(Math.hypot(s.x - a.x, s.y - a.y), Math.hypot(s.x - b.x, s.y - b.y)), g = 1 / (1 + (near / 260) ** 2)
          if (g > fizz) { this.at(v, s.x, s.y); fizz = g; fizzPan = this.pan }
        }
        for (const e of w.enemies) if (e.kind === 'ram' && e.act === 'attack' && e.grounded) {
          this.at(v, e.x, e.y)
          if (this.near > run) { run = this.near; runPan = this.pan }
        }
      }
      m.loop('fizz', 'fizz_loop', fizz, 1, fizzPan)
      m.loop('gallop', 'gallop_loop', run, 1.1, runPan, 'effects', 0.03)
      // The two spinning round each other, faster and faster.
      if (w.whirl) this.at(v, w.whirl.x, w.whirl.y)
      m.loop('whirl', 'whirl_loop', w.whirl && !paused && !held ? this.near : 0, w.whirl ? 1 + Math.min(0.5, w.whirl.t * 0.3) : 1, this.pan)
      m.loop('heart', 'heart_loop', paused ? 0 : danger, 1 + danger * 0.15, 0, 'effects', 0.3)
      m.loop('room', 'room_loop', paused ? 0.4 : 1, 1, 0, 'ambience', 0.5)

      // Into a fight quickly, out of it slowly.
      const goal = clamp(w.fight.intensity)
      this.heat += (goal - this.heat) * (1 - Math.exp(-dt / (goal > this.heat ? 0.4 : 1.6)))
      m.music(this.heat, paused ? 0.5 : w.over ? 0.6 : 1)
    } catch { /* sound must never stop the game */ }
  }

  ui(name: 'move' | 'pick' | 'back' | 'open' | 'close'): void {
    this.mixer.play(`ui_${name}`, { bus: 'ui' })
  }
}
