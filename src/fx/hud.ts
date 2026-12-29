// The little that is written on the page, by hand: brush letters for big words and numbers, a pen for
// sentences, tally strokes for counting. Each thing appears when it means something and leaves again;
// nothing is said twice. Everything is measured in units of a 900 high screen.
//
// There are no panels. Black writing reads on every colour of the paper. Only a sentence that has to
// be read while playing gets a torn strip of lighter paper, and the end of a try one pull of a wide brush.

import type { Painter, TextStyle, View } from '../gfx/api.ts'
import { C } from '../palette.ts'
import { SIDES, settings, type Action } from '../settings.ts'

/** What the buttons of each ball do. */
const WORDS = SIDES ? [['high right', 'right'], ['high left', 'left']] : [['jump', 'strike'], ['jump', 'strike']]
import { Move } from '../sim/balls.ts'
import { Moves } from '../sim/moves.ts'
import { RANKS, type BallId, type SimEvent, type World } from '../sim/types.ts'
import { define, flag, num } from '../tuning.ts'
import { clamp, clamp01, creep, Follow, lerp, outBack, outCubic, smooth } from './ease.ts'
import { part, strokes, type Strokes } from './strokes.ts'

export const Hd = define('HUD', {
  size: num(1, 0.6, 1.6, 0.05, 'Size of everything'),
  style: flag(true, 'Style rank'),
  rally: flag(true, 'Rally counter'),
  rallyFrom: num(2, 2, 6, 1, 'Rally counter from'),
  pointers: flag(true, 'Arrows to what is off screen'),
  uses: num(3, 1, 20, 1, 'Button reminder goes after', 'Uses of each button'),
  low: num(0.5, 0, 1, 0.05, 'Low health pulse', 'Red strokes at the edge of the page, on the side of the ball that has one pip left'),
  announce: num(1, 0.3, 3, 0.1, 'Announcements stay for', 'Seconds'),
  reason: num(1.1, 0, 4, 0.1, 'Reason of a defeat stays for', 'Seconds after the retry'),
})

type Key = 'inkJump' | 'inkStrike' | 'chalkJump' | 'chalkStrike' | 'freeze'
const KEYS: readonly Key[] = ['inkJump', 'inkStrike', 'chalkJump', 'chalkStrike', 'freeze']
/** Whose key it is; -1 is the one that belongs to neither. */
const ballOf = (k: Key): BallId | -1 => (k === 'freeze' ? -1 : k === 'inkJump' || k === 'inkStrike' ? 0 : 1)

/** A piece of a prompt. glue: no space before it, as for a comma after a key. */
interface Bit { str: string; key: Key | null; ball: BallId | -1; glue: boolean; line: boolean; w: number; row: number }

function parse(text: string): Bit[] {
  const out: Bit[] = []
  text.split('|').forEach((part, i) => {
    let fresh = i > 0
    for (const word of part.trim().split(/\s+/)) {
      let glue = false
      for (const s of word.split(/(\{\w+\})/)) {
        if (!s) continue
        const key = KEYS.find((k) => s === `{${k}}`) ?? null, name = s.replace(/\W/g, '')
        out.push({ str: s, key, ball: key ? ballOf(key) : name === 'Ink' ? 0 : name === 'Chalk' ? 1 : -1, glue, line: fresh, w: 0, row: 0 })
        glue = true
        fresh = false
      }
    }
  })
  return out
}

// Style objects are reused: the painter reads them at once and never keeps them. The thin light edge
// round black letters is what keeps them readable over hatching.
const big: TextStyle = { align: 'center', font: 'display', outline: 0, outlineColor: C.chalk, angle: 0 }
const pen: TextStyle = { align: 'left', font: 'text', outline: 0, outlineColor: C.chalk, angle: 0 }
const plain: TextStyle = { align: 'left', font: 'text' }
const capText: TextStyle = { align: 'center', font: 'display' }

/** Already said in the world, next to where it happened, or too common to be worth a line. */
const saidBefore = (word: string): boolean =>
  word === 'Hit' || word === 'Rally' || (settings.numbers && /^(Weak spot|Clash|Carom|Stomp|Skip|Wall kick|Twin leap|Whirl)/.test(word))

const tone = (b: BallId): number => (b === 0 ? C.ink : C.chalk)

/** Words that belong to what follows. */
const SMALL = /^(a|an|the|and|or|to|of|on|in|with|for|by|it|is|as|into|from|whoever)$/i

export class Hud {
  private world: World | null = null
  private s: Strokes | null = null
  private beat = 0 // counts redrawings, so that rough edges stay alive
  private t = 0
  private names: Record<Key, string> = { inkJump: '', inkStrike: '', chalkJump: '', chalkStrike: '', freeze: '' }
  private namesAt = -9
  private namesSet = 0 // goes up when any name changes
  private namesPad = false

  private rallyX = new Follow()
  private rallyY = new Follow()
  private rallyA = 0
  private rallyPop = 9
  private rallyStr = ''
  private rallyN = 0
  private rallyEnd = 9

  private styleA = 0
  private rankPop = 9
  private rankUp = true
  private seen: string[] = []
  private feed: { str: string; t: number }[] = [{ str: '', t: 9 }, { str: '', t: 9 }, { str: '', t: 9 }]

  private headA = 0 // the fight header is there
  private headBig = 0 // 1: announced large, 0: at its place
  private headT = 9
  private headStr = ''
  private clear = false
  private total = 0
  private pop = new Float32Array(32).fill(-1) // seconds since each pip went, -1 while it is there

  private sign: Bit[] | null = null
  private signText = ''
  private signA = 0
  private parsed = new Map<string, Bit[]>()

  private used: Record<Key, number> = { inkJump: 0, inkStrike: 0, chalkJump: 0, chalkStrike: 0, freeze: 0 }
  private keyA: Record<Key, number> = { inkJump: 0, inkStrike: 0, chalkJump: 0, chalkStrike: 0, freeze: 0 }

  private why = ''
  private whyT = 9 // seconds since the retry, 0 while it is over
  private whyA = 0

  private dt = 0 // since the last drawing
  private drawn = 0
  private left = new Follow() // how much the red pulse shows on each side
  private right = new Follow()
  private away: [number, number] = [0, 0]

  event(e: SimEvent, _w: World): void {
    switch (e.type) {
      case 'jump': this.used[e.ball === 0 ? 'inkJump' : 'chalkJump']++; break
      case 'hold': if (e.on) this.used.freeze++; break
      case 'seek': this.used[e.ball === 0 ? 'inkStrike' : 'chalkStrike']++; break
      case 'rally':
        this.rallyN = e.count
        this.rallyStr = String(e.count)
        this.rallyPop = 0
        this.rallyEnd = 9
        break
      case 'rallyEnd': this.rallyEnd = 0; break
      case 'rank': this.rankPop = 0; this.rankUp = e.up; break
      case 'wave':
        this.headStr = e.of > 1 ? `Wave ${e.n} of ${e.of}` : ''
        this.headT = 0
        this.clear = false
        this.total = 0
        this.pop.fill(-1)
        break
      case 'fightStart': this.headStr = ''; this.headT = 9; this.total = 0; this.clear = false; break
      case 'fightEnd': this.headStr = 'Clear!'; this.headT = 0; this.clear = true; break
      case 'over': this.why = e.cause; this.whyT = 0; break
    }
  }

  /** A new attempt: keep what the player has learned and why the last one ended, drop the rest. */
  private restart(w: World): void {
    this.world = w
    this.rallyA = this.rallyN = this.styleA = this.headA = 0
    this.rallyEnd = this.headT = this.rankPop = 9
    this.total = 0
    this.clear = false
    this.seen.length = 0
    for (const f of this.feed) f.t = 9
    this.left.set(0); this.right.set(0)
  }

  update(w: World, dt: number): void {
    dt = clamp(dt, 0, 0.1)
    this.t += dt
    if (w !== this.world) this.restart(w)

    // --- rally: stays just below the pair. Above it are the damage numbers and whatever the balls are flying at.
    const [a, b] = w.balls, live = w.rally.count >= Hd.rallyFrom
    this.rallyPop += dt
    this.rallyEnd += dt
    const rx = (a.x + b.x) / 2, ry = Math.max(a.y, b.y) + a.r
    if (this.rallyA < 0.02) { this.rallyX.set(rx); this.rallyY.set(ry) }
    this.rallyX.step(rx, 0.22, dt)
    this.rallyY.step(ry, 0.22, dt)
    this.rallyA = creep(this.rallyA, live && Hd.rally ? 1 : 0, dt * (live ? 9 : 2.6))

    // --- style
    this.rankPop += dt
    // Comes with the first real trick and then stays until it has all drained away.
    const some = w.style.rank > 0 || w.style.points > (this.styleA > 0 ? 0.03 : 0.3)
    this.styleA = creep(this.styleA, Hd.style && some ? 1 : 0, dt * 4)
    for (const f of this.feed) f.t += dt
    this.words(w.style.recent)

    // --- fight
    this.headT += dt
    const f = w.fight, stays = f.on && !this.clear
    this.headA = creep(this.headA, stays || (this.clear && this.headT < Hd.announce) ? 1 : 0, dt * (stays ? 5 : 3))
    this.headBig = creep(this.headBig, this.headT < Hd.announce && (this.clear || !!this.headStr) ? 1 : 0, dt * (this.headT < 0.2 ? 30 : 3))
    if (f.on) this.total = Math.min(this.pop.length, Math.max(this.total, f.left))
    for (let i = 0; i < this.total; i++) this.pop[i] = i < f.left ? -1 : this.pop[i]! < 0 ? 0 : this.pop[i]! + dt

    // --- prompt of the place a ball is in. Not in a fight: nobody reads then, and the place is busy.
    let text = ''
    if (w.held.on) text = !settings.prompts ? '' : this.used.freeze > 3 ? '{freeze} go on' : 'Give each ball a jump or a strike, then {freeze} to let it happen'
    else if (settings.prompts && !f.on && !w.over) {
      for (const s of w.signs) {
        for (const c of w.balls) if (!text && c.x > s.x && c.x < s.x + s.w && c.y > s.y && c.y < s.y + s.h) text = s.text
      }
    }
    if (text !== this.signText) {
      this.signA = creep(this.signA, 0, dt * (w.held.on ? 20 : 7))
      if (this.signA === 0) {
        this.signText = text
        if (text && !this.parsed.has(text)) this.parsed.set(text, parse(text))
        this.sign = this.parsed.get(text) ?? null
      }
    } else this.signA = creep(this.signA, text ? 1 : 0, dt * (w.held.on ? 9 : 4))

    // --- reminder of the buttons, one by one gone once they have been used, and not while a prompt shows the same key
    for (const k of KEYS) {
      let on = settings.prompts && this.used[k] < Hd.uses && !w.over
      if (on && this.sign) for (const q of this.sign) if (q.key === k) on = false
      this.keyA[k] = creep(this.keyA[k], on ? 1 : 0, dt * 2.5)
    }

    // --- why it ended
    if (!w.over && this.whyT < 9) this.whyT += dt
    this.whyA = this.why && (w.over || this.whyT < Hd.reason) ? 1 : 0
  }

  /** Finds out which style words are new since the last frame: the list only grows at its end. */
  private words(now: readonly string[]): void {
    const old = this.seen
    let same = now.length === old.length
    for (let i = 0; same && i < now.length; i++) same = now[i] === old[i]
    if (same) return
    let keep = Math.min(old.length, now.length)
    for (; keep > 0; keep--) {
      let fits = true
      for (let i = 0; fits && i < keep; i++) fits = old[old.length - keep + i] === now[i]
      if (fits) break
    }
    for (let i = keep; i < now.length; i++) {
      const word = now[i]!
      if (saidBefore(word)) continue
      const last = this.feed.pop()!
      last.str = word
      last.t = 0
      this.feed.unshift(last)
    }
    old.length = 0
    for (const s of now) old.push(s)
  }

  // --- drawing ---------------------------------------------------------------------------

  private sx = 0
  private sy = 0
  /** World to screen, into sx and sy. */
  private project(p: Painter, v: View, x: number, y: number): void {
    const c = Math.cos(v.roll) * v.zoom, s = Math.sin(v.roll) * v.zoom, dx = x - v.x, dy = y - v.y
    this.sx = p.width / 2 + dx * c - dy * s
    this.sy = p.height / 2 + dx * s + dy * c
  }

  draw(p: Painter, w: World, a: number, v: View, keyName: (a: Action) => string, usingPad: boolean): void {
    const s = this.s ??= strokes(p)
    p.space('screen')
    this.dt = clamp(this.t - this.drawn, 0, 0.1) // 0 while paused, when update does not run
    this.drawn = this.t
    this.beat = Math.floor(this.t * 8)
    // Looking the names up goes through the whole key table, so not in every frame.
    if (this.t - this.namesAt > 0.3 || usingPad !== this.namesPad || this.t < this.namesAt) {
      this.namesAt = this.t
      this.namesPad = usingPad
      for (const k of KEYS) { const name = keyName(k); if (name !== this.names[k]) { this.names[k] = name; this.namesSet++ } }
    }
    const k = Hd.size * clamp(p.width / 1050, 0.66, 1), line = settings.highContrast ? 2 : 1
    this.low(p, s, w, a, v)
    if (Hd.pointers) this.pointers(p, s, w, a, v, k)
    if (w.held.on) this.orders(p, s, w, v, k, line)
    else if (this.rallyA > 0.01) this.rally(p, s, w, a, v, k, line)
    if (this.styleA > 0.01) this.style(p, s, w, k, line)
    if (this.headA > 0.01 && !w.held.on) this.header(p, s, w, k, line)
    if (this.signA > 0.01 && this.sign) this.prompt(p, s, w, a, v, this.sign, k)
    if (!w.held.on) this.reminder(p, s, k, line)
    if (this.whyA > 0) this.reason(p, s, w, k)
  }

  /** Red crayon strokes at the edge of the page, on the side of the ball that has one pip left. */
  private low(p: Painter, s: Strokes, w: World, a: number, v: View): void {
    let l = 0, r = 0
    for (const b of w.balls) {
      if (b.down || b.hp !== 1 || b.maxHp < 2 || w.over) continue
      this.project(p, v, lerp(b.px, b.x, a), 0)
      const q = smooth(p.width * 0.25, p.width * 0.75, this.sx)
      l = Math.max(l, 1 - q); r = Math.max(r, q)
    }
    // The side follows the ball slowly, so it never jumps from one edge to the other.
    this.left.step(l, 0.6, this.dt); this.right.step(r, 0.6, this.dt)
    const breath = 0.72 + 0.28 * Math.sin(this.t * 5.2), tall = p.height / 700
    for (let side = 0; side < 2; side++) {
      const on = (side ? this.right.x : this.left.x) * Hd.low * 2 * settings.flash
      if (on < 0.04) continue
      const out = 150 * (1 - Math.min(1, on) * breath * 0.8)
      p.sprite(s.edge[(this.beat >> 1) & 1]!, side ? p.width + out : -out, p.height / 2, 1, tall, side ? Math.PI : 0, 1, C.danger)
    }
  }

  // --- arrows to what is outside the picture

  private pointers(p: Painter, s: Strokes, w: World, a: number, v: View, k: number): void {
    const W = p.width, H = p.height
    let near = 1e9, nx = 0, ny = 0, inView = 0
    for (const e of w.enemies) {
      if (e.act === 'dead' || e.kind === 'dummy') continue
      this.project(p, v, lerp(e.px, e.x, a), lerp(e.py, e.y, a))
      const x = this.sx, y = this.sy, r = e.r * v.zoom, out = Math.max(-x - r, x - r - W, -y - r, y - r - H)
      if (out < 0) { inView++; continue }
      const d = Math.hypot(x - W / 2, y - H / 2)
      if (d < near) { near = d; nx = x; ny = y }
      if (e.act !== 'windup' && e.act !== 'attack') continue
      const hot = e.act === 'attack', t = hot ? 1 : clamp01(e.actT / e.actDur)
      this.threat(p, s, x, y, smooth(0, 30, out), hot ? C.danger : C.warn, hot ? 1.1 : 1, hot ? -1 : t, k)
    }
    for (const q of w.shots) {
      if (q.side !== 'enemy') continue
      this.project(p, v, lerp(q.px, q.x, a), lerp(q.py, q.y, a))
      const x = this.sx, y = this.sy, out = Math.max(-x, x - W, -y, y - H)
      // Only those that are coming this way and not far.
      if (out < 0 || out > 600 || q.vx * (W / 2 - x) + q.vy * (H / 2 - y) < 0) continue
      this.threat(p, s, x, y, 1 - smooth(300, 600, out), C.danger, 0.6, -1, k)
    }
    // Everyone left in the fight is somewhere else: show the way to the nearest.
    if (w.fight.on && !inView && near < 1e9) {
      this.edge(W, H, nx, ny, 40 * k)
      p.sprite(s.arrow[0]!, this.sx, this.sy, 1.25 * k, 1.25 * k, Math.atan2(this.uy, this.ux), 1, C.enemy)
    }
    for (const b of w.balls) {
      this.project(p, v, lerp(b.px, b.x, a), lerp(b.py, b.y, a))
      const x = this.sx, y = this.sy, r = b.r * v.zoom, out = Math.max(-x - r * 0.4, x - r * 0.4 - W, -y - r * 0.4, y - r * 0.4 - H)
      const on = this.away[b.id] = creep(this.away[b.id], out > 0 ? 1 : 0, this.dt * 7)
      if (on < 0.03) continue
      this.edge(W, H, x, y, 64 * k)
      const g = 1.45 * k * outBack(on, 1.5)
      p.sprite(b.id === 0 ? s.inkBall : s.chalkBall, this.sx, this.sy, g, g, 0)
      p.sprite(s.arrow[this.beat & 1]!, this.sx + this.ux * 34 * k, this.sy + this.uy * 34 * k, 0.95 * g, 0.95 * g, Math.atan2(this.uy, this.ux), 1, tone(b.id))
    }
  }

  private ux = 1
  private uy = 0
  /** The point on the frame `inset` from the edge towards x, y: into sx, sy, with the direction in ux, uy. */
  private edge(W: number, H: number, x: number, y: number, inset: number): void {
    const dx = x - W / 2, dy = y - H / 2, d = Math.hypot(dx, dy) || 1
    const s = Math.min((W / 2 - inset) / Math.max(Math.abs(dx), 1e-3), (H / 2 - inset) / Math.max(Math.abs(dy), 1e-3))
    this.sx = W / 2 + dx * s; this.sy = H / 2 + dy * s
    this.ux = dx / d; this.uy = dy / d
  }

  /** A jagged spot with its longest point towards the threat. "!" and a closing circle while it is only a warning. grow: 0..1 as it leaves the picture. t: how far the warning is, or -1. */
  private threat(p: Painter, s: Strokes, x: number, y: number, grow: number, color: number, size: number, t: number, k: number): void {
    if (grow < 0.05) return
    this.edge(p.width, p.height, x, y, 50 * k)
    const g = k * size * grow * (1 + 0.07 * Math.sin(this.t * 16)), an = Math.atan2(this.uy, this.ux), X = this.sx, Y = this.sy, spot = s.warn[this.beat % 3]!
    p.sprite(spot, X, Y, 1.2 * g, 1.2 * g, an, 1, C.ink)
    p.sprite(spot, X, Y, g, g, an, 1, color)
    if (t < 0) return
    big.outline = 0; big.angle = 0
    p.text('!', X, Y, 34 * g, C.ink, 1, big)
    const c = (0.62 + 0.62 * (1 - t)) * g
    p.sprite(s.loop[this.beat % 3]!, X, Y, c, c, 0, smooth(0, 0.15, t), color)
  }

  // --- while time stands still

  /** What each ball has been told to do, written beside it like a note on a plan. */
  private orders(p: Painter, s: Strokes, w: World, v: View, k: number, line: number): void {
    const [o0, o1] = w.held.orders, both = o0.strike && o1.strike, [a, b] = w.balls
    big.angle = 0
    if (both) {
      // They will meet in the middle: say what comes of it.
      this.project(p, v, (a.x + b.x) / 2, (a.y + b.y) / 2)
      big.outline = 3 * k * line
      big.angle = -0.06
      p.text(w.rally.count >= Moves.whirlAt ? 'Whirl!' : 'Clash!', this.sx, this.sy - 44 * k, 50 * k, C.ink, 1, big)
      big.angle = 0
    }
    for (const c of w.balls) {
      const o = w.held.orders[c.id]
      if (!o.jump && !o.strike) continue
      const t = w.balls[c.id ? 0 : 1], ink = tone(c.id), near = Math.abs(t.x - c.x) * v.zoom < 130 * k && Math.abs(t.y - c.y) * v.zoom < 90 * k
      this.project(p, v, c.x, c.y)
      // Notes of two balls side by side lean away from each other.
      const x = this.sx + (near ? (t.x > c.x ? -1 : 1) * 26 * k : 0)
      let y = this.sy - c.r * v.zoom - 26 * k
      big.outlineColor = c.id ? C.ink : C.chalk
      big.outline = 2.4 * k * line
      if (o.strike && !both) { p.text(WORDS[c.id]![1]!, x, y, 34 * k, ink, 1, big); y -= 34 * k }
      if (o.jump) {
        p.text(WORDS[c.id]![0]!, x, y, 34 * k, ink, 1, big)
        p.sprite(s.arrow[this.beat >> 2 & 1]!, x, y - 32 * k, 1.1 * k, 1.1 * k, -Math.PI / 2, 1, ink)
      }
    }
    big.outlineColor = C.chalk
  }

  // --- rally

  private rally(p: Painter, s: Strokes, w: World, a: number, v: View, k: number, line: number): void {
    const n = this.rallyN, gone = this.rallyEnd < 2 ? this.rallyEnd : 0
    this.project(p, v, this.rallyX.x, this.rallyY.x)
    const size = (56 + Math.min(n, 12) * 5) * k, W = p.width
    const x = clamp(this.sx, 90 * k, W - 90 * k), y = clamp(this.sy + 24 * k + size * 0.45, 190 * k, p.height - 118 * k) + gone * 60 * k
    const pop = this.rallyPop < 0.22 ? lerp(1.65, 1, outBack(this.rallyPop / 0.22, 1.2)) : 1
    let fit = outBack(clamp01(this.rallyA), 1.2)
    for (const e of w.enemies) {
      // Smaller in front of an enemy: what that one does matters more.
      if (e.act === 'dead') continue
      this.project(p, v, lerp(e.px, e.x, a), lerp(e.py, e.y, a))
      if (Math.abs(this.sx - x) < e.r * v.zoom + size * 0.5 && Math.abs(this.sy - y) < e.r * v.zoom + size * 0.7) fit = Math.min(fit, 0.6)
    }
    if (fit < 0.05) return
    // Written by whoever struck last: black with a chalk edge, or white with an ink edge.
    if (w.rally.last !== -1) this.rallyBy = w.rally.last
    const z = size * pop * fit, c = tone(this.rallyBy), dry = w.rally.dry > Move.tire, whirl = n >= Moves.whirlAt && !gone && !dry
    // Too long in the air: strikes no longer come back, so say what helps instead of what it is.
    const label = dry ? 'land to go on' : whirl ? 'clash for a whirl' : 'rally'
    // From here on a clash becomes something else: the number gets circled and says so.
    if (whirl) p.sprite(s.loop[this.beat % 3]!, x, y, z / 96, z / 104, 0, 1, C.weak)
    big.outlineColor = this.rallyBy ? C.ink : C.chalk
    big.angle = -0.08 + (this.rallyPop < 0.22 ? (n & 1 ? 0.16 : -0.16) * (1 - this.rallyPop / 0.22) : 0)
    big.outline = z * 0.07 * line
    p.text(this.rallyStr, x, y, z, c, 1, big)
    big.angle = -0.05
    big.outline = 2.6 * k * line
    p.text(label, x + 2 * k, y + (size * (whirl ? 0.6 : 0.44) + 12 * k) * fit, 27 * k * fit, c, 1, big)
    big.angle = 0
    big.outlineColor = C.chalk
  }
  private rallyBy: BallId = 0

  // --- style

  private style(p: Painter, s: Strokes, w: World, k: number, line: number): void {
    // A big brushed letter in the corner, underlined as far as the next one.
    const rank = w.style.rank, top = RANKS.length - 1, W = p.width, x = W - (rank === top ? 118 : 104) * k, wide = 150 * k
    const y = 74 * k - (1 - outCubic(this.styleA)) * 240 * k, t = this.rankPop
    const pop = t < 0.3 ? (this.rankUp ? lerp(2, 1, outBack(t / 0.3, 1.4)) : lerp(0.75, 1, t / 0.3)) : 1
    const word = RANKS[rank] || 'style', size = (rank === 0 ? 40 : rank === top ? 68 : 124 + rank * 4) * k * pop
    // The two highest get the balls' own marks behind them.
    if (rank >= top - 1) {
      p.sprite(s.burst[1]![(this.beat >> 1) % 5]!, x + 26 * k, y + 4 * k, 1.05 * k, 0.9 * k, 0.4, 1, C.chalk)
      p.sprite(s.burst[0]![(this.beat >> 2) % 6]!, x - 34 * k, y - 4 * k, 0.75 * k, 0.65 * k, 2, 1, C.ink)
    }
    if (rank === top) p.sprite(s.swipe[0]!, x, y, 0.165 * k * pop, 0.5 * k * pop, -0.09, 1, C.ink)
    big.angle = rank === 0 ? -0.05 : -0.1
    big.outline = Math.max(2.4 * k, size * 0.045) * line
    p.text(word, x, y, size, rank === top ? C.chalk : C.ink, 1, big)
    big.angle = 0
    const by = y + (rank ? 64 : 34) * k, u = s.under[0]!, sx = wide / u.w, sy = 1.15 * k, fill = clamp01(w.style.points)
    part(p, u, 0, 1, x - wide / 2, by, sx, sy * 0.5, -0.03, 0.34, C.ink) // how far there is to go, in pencil
    part(p, u, 0, 0.04 + 0.96 * fill, x - wide / 2, by, sx, sy, -0.03, 1, C.ink)
    // What earned it, jotted down one under the other.
    let fy = by + 34 * k
    pen.align = 'right'; pen.angle = -0.03; pen.outline = 2 * k * line
    for (const f of this.feed) {
      if (!f.str || f.t > 2.2) continue
      const on = f.t < 0.16 ? outCubic(f.t / 0.16) : 1 - smooth(1.95, 2.2, f.t)
      p.text(f.str, W - 26 * k + (1 - on) * 260 * k, fy, 23 * k, C.ink, 1, pen)
      fy += 31 * k * on
    }
    pen.align = 'left'; pen.angle = 0
  }

  // --- fight

  private header(p: Painter, s: Strokes, w: World, k: number, line: number): void {
    // At the top of the page, large while it is news and then small. It never comes down into the fight.
    if (!this.headStr) return
    const f = w.fight, g = smooth(0, 1, this.headBig), z = lerp(1, this.clear ? 2.5 : 1.7, g) * k, x = p.width / 2
    const intro = this.headT < 0.28 ? outBack(this.headT / 0.28, 1.6) : 1, size = 40 * z * intro
    const y = 12 * k + 21 * z - (1 - outCubic(this.headA)) * 120 * k
    const n = this.clear ? 0 : this.total, gap = n ? Math.min(17 * z, (p.width * 0.4) / n) : 0
    const tw = p.measure(this.headStr, size, 'display'), all = tw + (n ? 20 * z + gap * n : 0), left = x - all / 2
    big.angle = this.clear ? -0.05 : 0
    big.outline = Math.max(2.4 * k, size * 0.055) * line
    p.text(this.headStr, left + tw / 2, y, size, C.ink, 1, big)
    big.angle = 0
    if (this.clear) part(p, s.under[1]!, 0, clamp01(this.headT / 0.22), x - tw * 0.575, y + size * 0.52, (tw * 1.15) / s.under[1]!.w, 1.3 * z, -0.05, 1, C.good)
    // A red stroke for each beast still to beat; a beaten one is crossed out.
    for (let i = 0; i < n; i++) {
      const px = left + tw + 20 * z + (i + 0.5) * gap, there = i < f.left, t = this.pop[i]!
      p.sprite(s.tally[i % 5]!, px, y, 0.78 * z, 0.78 * z, 0, there ? 1 : 0.45, C.enemy)
      if (there) continue
      const sz = 0.72 * z * (t < 0.2 ? 1.5 - 2.5 * t : 1)
      part(p, s.strike[i % 3]!, 0, clamp01(t / 0.12), px, y, sz, sz, 0, 1, C.ink)
    }
  }

  // --- keys and prompts

  /** Which of the three key pictures a name needs. */
  private capSize(p: Painter, name: string, h: number): number { const w = p.measure(name, h * 0.86, 'display') / h; return w < 0.72 ? 0 : w < 1.25 ? 1 : 2 }
  private capWidth(p: Painter, name: string, h: number): number { return h * CAP[this.capSize(p, name, h)]! }

  /** A key in the medium of its ball: a black dab with a white letter, or a white one with a black letter; the one for neither is a scrap of coloured paper. x is its left side, y its middle. */
  private cap(p: Painter, s: Strokes, name: string, x: number, y: number, h: number, b: BallId | -1): number {
    const i = this.capSize(p, name, h), w = h * CAP[i]!, z = h / 32, fit = Math.min(1, (w * 0.86) / Math.max(1, p.measure(name, h * 0.86, 'display')))
    p.sprite((b === 0 ? s.keyInk : s.keyChalk)[i]!, x + w / 2, y, z, z, 0, 1, b === 0 ? C.ink : b === 1 ? 0xffffff : C.paperMustard)
    p.text(name, x + w / 2, y, h * 0.86 * fit, b === 0 ? C.chalk : C.ink, 1, capText)
    return w
  }

  private bitWidth(p: Painter, q: Bit, size: number, h: number): number {
    if (q.key) return this.capWidth(p, this.names[q.key], h)
    return p.measure(q.str, size, 'text') + (q.ball >= 0 ? size * 1.1 : 0)
  }

  /**
   * Breaks a prompt into lines of about the same length, and not where it reads badly: a line should
   * not begin with a key ("... Strike with / [F] and [J]"), part two keys, or end on a small word. Tries every way to
   * break it, so it only runs when the text, the keys or the screen change.
   */
  private layout(p: Painter, sign: Bit[], size: number, h: number, most: number): void {
    const n = sign.length, space = size * 0.3
    for (const q of sign) q.w = this.bitWidth(p, q, size, h)
    const best = new Array<number>(n + 1).fill(Infinity), from = new Array<number>(n + 1).fill(0)
    best[0] = 0
    for (let i = 0; i < n; i++) {
      if (best[i] === Infinity || (sign[i]!.glue && i > 0)) continue
      let w = 0
      for (let j = i; j < n; j++) {
        const q = sign[j]!
        if (j > i && q.line) break
        w += q.w + (j > i && !q.glue ? space : 0)
        if (w > most && j > i) break
        const next = sign[j + 1]
        if (next?.glue) continue
        let cost = 1.1 + ((most - w) / most) ** 2 * 2
        if (i > 0 && !sign[i]!.line && sign[i]!.key) cost += 1.5
        // Best after a sentence, good after a comma, bad after a small word or between two keys.
        if (next && !next.line) cost += q.key || SMALL.test(q.str) ? 0.9 : /\.$/.test(q.str) ? -1.2 : /,$/.test(q.str) ? -0.6 : 0
        if (best[i]! + cost < best[j + 1]!) { best[j + 1] = best[i]! + cost; from[j + 1] = i }
      }
    }
    const cuts: number[] = []
    for (let j = n; j > 0; j = from[j]!) cuts.unshift(from[j]!)
    this.rows = cuts.map((a, r) => {
      const end = cuts[r + 1] ?? n
      let w = 0
      for (let j = a; j < end; j++) { sign[j]!.row = r; w += sign[j]!.w + (j > a && !sign[j]!.glue ? space : 0) }
      return w
    })
    this.widest = Math.max(...this.rows)
  }
  private rows: number[] = [] // widths
  private widest = 0
  private laidFor: Bit[] | null = null
  private laidW = 0
  private laidKeys = 0

  private duck = 0
  private prompt(p: Painter, s: Strokes, w: World, a: number, v: View, sign: Bit[], k: number): void {
    const size = 24 * k, h = 32 * k, space = size * 0.28, row = 42 * k, W = p.width
    // Between the corners where there is room, below them where there is not.
    const beside = W > 960 * k, most = Math.min(beside ? W - 480 * k : W - 90 * k, 660 * k)
    if (this.laidFor !== sign || this.laidW !== most || this.laidKeys !== this.namesSet) {
      this.laidFor = sign; this.laidW = most; this.laidKeys = this.namesSet
      this.layout(p, sign, size, h, most)
    }
    const n = this.rows.length, strip = s.torn[Math.min(n, s.torn.length) - 1]!, wide = this.widest + 74 * k, high = (n * 42 + 24) * k, y0 = (beside ? 14 : 176) * k
    // Makes room for a ball that flies up there.
    for (const b of w.balls) {
      this.project(p, v, lerp(b.px, b.x, a), lerp(b.py, b.y, a))
      if (Math.abs(this.sx - W / 2) < wide / 2 + 20 && this.sy < y0 + high + 50) this.duck = Math.min(1, this.duck + this.dt * 12)
    }
    this.duck = Math.max(0, this.duck - this.dt * 5)
    const shown = outCubic(this.signA) * (1 - smooth(0, 0.7, this.duck)), top = y0 - (1 - shown) * (y0 + high + 30)
    if (shown < 0.01) return
    p.sprite(strip, W / 2, top + high / 2, wide / (strip.w - 16), high / (strip.h - 16), 0)
    let last = -1, x = 0
    for (const q of sign) {
      if (q.row !== last) { last = q.row; x = W / 2 - this.rows[last]! / 2 } else if (!q.glue) x += space
      const y = top + high / 2 + (last - (n - 1) / 2) * row
      if (q.key) this.cap(p, s, this.names[q.key], x, y, h, ballOf(q.key))
      else {
        if (q.ball >= 0) p.sprite(q.ball === 0 ? s.inkBall : s.chalkBall, x + size * 0.46, y, size / 29, size / 29, 0)
        p.text(q.str, x + (q.ball >= 0 ? size * 1.1 : 0), y, size, C.text, 1, plain)
      }
      x += q.w
    }
  }

  private reminder(p: Painter, s: Strokes, k: number, line: number): void {
    const h = 35 * k, size = 25 * k, W = p.width
    // Both sides get the width of the longer one, whatever the keys are called.
    let caps = 0
    for (let b = 0; b < 2; b++) caps = Math.max(caps, this.capWidth(p, this.names[b ? 'chalkJump' : 'inkJump'], h) + this.capWidth(p, this.names[b ? 'chalkStrike' : 'inkStrike'], h))
    const most = (i: number): number => Math.max(p.measure(WORDS[0]![i]!, size, 'text'), p.measure(WORDS[1]![i]!, size, 'text')), tj = most(0), ts = most(1), g = 8 * k, wide = 36 * k + g * 6 + caps + tj + ts
    // The key for stopping time belongs to neither, so it goes between them, or above them on a narrow screen.
    const wf = this.capWidth(p, this.names.freeze, h) + g + p.measure('stop time', size, 'text'), mid = wide * 2 + wf + 150 * k < W, half = mid ? wf / 2 + 56 * k : 30 * k
    pen.outline = 2.4 * k * line
    const f = outCubic(this.keyA.freeze)
    if (f > 0.01) {
      const x = W / 2 - wf / 2, y = p.height - (mid ? 40 : 88) * k + (1 - f) * 140 * k, w = this.cap(p, s, this.names.freeze, x, y, h, -1)
      p.text('stop time', x + w + g, y, size, C.ink, 1, pen)
    }
    for (let b = 0; b < 2; b++) {
      const j = this.keyA[b ? 'chalkJump' : 'inkJump'], q = this.keyA[b ? 'chalkStrike' : 'inkStrike'], on = outCubic(Math.max(j, q))
      if (on < 0.01) continue
      const nj = this.names[b ? 'chalkJump' : 'inkJump'], ns = this.names[b ? 'chalkStrike' : 'inkStrike'], wj = this.capWidth(p, nj, h), ws = this.capWidth(p, ns, h)
      const y = p.height - 40 * k + (1 - on) * 90 * k
      // Left hand on the left, right hand on the right.
      let x = (b ? W / 2 + half : W / 2 - half - wide) + (caps - wj - ws) / 2
      p.sprite(b === 0 ? s.inkBall : s.chalkBall, x + 18 * k, y, 1.2 * k, 1.2 * k, 0)
      x += 36 * k + g
      // A button that has been learned leaves its place empty rather than moving the other one.
      if (j > 0.5) { this.cap(p, s, nj, x, y, h, b as BallId); p.text(WORDS[b]![0]!, x + wj + g, y, size, C.ink, 1, pen) }
      x += wj + g + tj + g * 3
      if (q > 0.5) { this.cap(p, s, ns, x, y, h, b as BallId); p.text(WORDS[b]![1]!, x + ws + g, y, size, C.ink, 1, pen) }
    }
  }

  // --- the end

  private reason(p: Painter, s: Strokes, w: World, k: number): void {
    // One pull of a wide brush across the page, and the reason in chalk on it.
    const W = p.width, y = 290, sx = (W * 1.1) / 1260, sy = 0.86 * k
    const come = w.over ? clamp01(w.over.t / 0.16) : 1, go = w.over ? 0 : clamp01((this.whyT - Hd.reason + 0.25) / 0.25)
    if (go >= 1) return
    part(p, s.swipe[0]!, go, come, W / 2, y, sx, sy, -0.022, 1, C.ink)
    if (come < 0.6 || go > 0.5) return
    const size = Math.min(62 * k, (W * 0.86) / Math.max(p.measure(this.why, 1, 'display'), 0.01))
    big.outline = 0; big.angle = -0.022
    p.text(this.why, W / 2, y - (w.over ? 14 * k : 0), size, C.chalk, 1, big)
    if (w.over && w.over.t > 0.24) p.text('again...', W / 2 + 10 * k, y + 36 * k, 36 * k * outBack(clamp01((w.over.t - 0.24) / 0.18)), C.chalkShade, 1, big)
    big.angle = 0
  }
}

/** Widths of the three key pictures against their height. */
const CAP = [1.14, 1.64, 2.34] as const
