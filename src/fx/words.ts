// Damage numbers and the few words that go with them, written with the brush of the ball that hit:
// black with a chalk edge for Ink, white with an ink edge for Chalk. They pop above what was hit, sit
// a little crooked and are gone within a second. A new one looks for a free spot, so they never lie
// on top of each other.

import type { Painter, TextStyle, View } from '../gfx/api.ts'
import { clamp01, lerp, outBack, outCubic, rnd } from './ease.ts'

const MAX = 20

interface Word { on: boolean; enemy: number; num: number; str: string; word: string; x: number; y: number; size: number; t: number; dur: number; color: number; halo: number; tilt: number }

export class Words {
  private list: Word[] = Array.from({ length: MAX }, () => ({ on: false, enemy: -1, num: 0, str: '', word: '', x: 0, y: 0, size: 0, t: 0, dur: 1, color: 0, halo: 0, tilt: 0 }))
  private style: TextStyle = { align: 'center', font: 'display', outline: 4, outlineColor: 0x1b1a2e }

  clear(): void { for (const w of this.list) w.on = false }
  get count(): number { let n = 0; for (const w of this.list) if (w.on) n++; return n }

  /** num 0: only the word. Hits on the same enemy in quick succession add up in one number. */
  add(enemy: number, num: number, word: string, x: number, y: number, size: number, color: number, halo: number, dur: number): void {
    let slot: Word | null = null
    for (const w of this.list) {
      if (w.on && enemy >= 0 && w.enemy === enemy && w.t < 0.16) {
        w.num += num
        w.str = w.num > 0 ? String(w.num) : ''
        if (size >= w.size) { w.size = size; w.color = color; w.halo = halo }
        if (word) w.word = word
        w.t = 0
        w.dur = Math.max(w.dur, dur)
        return
      }
      if (!w.on) slot ??= w
    }
    if (!slot) for (const w of this.list) if (!slot || w.t / w.dur > slot.t / slot.dur) slot = w
    const s = slot!
    s.on = false
    s.enemy = enemy; s.num = num; s.str = num > 0 ? String(num) : ''; s.word = word
    s.size = size; s.t = 0; s.dur = dur; s.color = color; s.halo = halo; s.x = x; s.y = y
    s.tilt = (rnd() - 0.5) * 0.24
    // Up until it is clear of every other one that is still fresh enough to read.
    for (let tries = 0; tries < 6; tries++) {
      let hit = false
      for (const w of this.list) {
        if (!w.on || w.t > w.dur * 0.75) continue
        const oy = w.y - rise(w)
        if (Math.abs(w.x - s.x) < (wide(w) + wide(s)) / 2 && s.y > oy - tall(w) && s.y - tall(s) < oy) { s.y = oy - tall(w) - 4; hit = true }
      }
      if (!hit) break
    }
    s.on = true
  }

  step(dt: number): void { for (const w of this.list) if (w.on && (w.t += dt) >= w.dur) w.on = false }

  draw(p: Painter, v: View, big: number, outline: number): void {
    // Partly grows back when the camera is far out, so it stays readable without covering the fight.
    const k = big / v.zoom ** 0.55
    for (const o of this.list) {
      if (!o.on) continue
      const t = o.t / o.dur, pop = o.t < 0.16 ? lerp(1.7, 1, outBack(o.t / 0.16, 1.6)) : 1, end = clamp01((1 - t) / 0.2)
      const size = o.size * k * pop * end, x = o.x, y = o.y - rise(o)
      if (size < 5) continue
      const s = this.style
      s.outlineColor = o.halo
      s.angle = o.tilt
      s.outline = size * 0.09 * outline
      if (o.str) p.text(o.str, x, y - size * 0.38, size, o.color, 1, s)
      if (o.word) {
        const ws = o.str ? size * 0.56 : size
        s.outline = ws * 0.1 * outline
        p.text(o.word, x, y - (o.str ? size * 1.02 : size * 0.38), ws, o.color, 1, s)
      }
    }
  }
}

const rise = (w: Word): number => 34 * outCubic(clamp01(w.t / w.dur))
const wide = (w: Word): number => Math.max(w.str.length * w.size * 0.6, w.word.length * w.size * (w.str ? 0.34 : 0.58)) + 8
const tall = (w: Word): number => w.size * (w.str && w.word ? 1.45 : 0.9)
