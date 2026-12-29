// Plays recordings through a small mixing desk:
//   effects, music, ambience and menus -> master -> limiter -> speakers.
// Effects and ambience share a filter that closes while time stands still; menus never pass it.
// Nothing in here makes a sound of its own; the filters and gains only shape recordings.

import { settings } from '../settings.ts'
import { define, num } from '../tuning.ts'
import { FILES } from './files.ts'
import { sound, SOUND_NAMES, type SoundName } from './sounds.ts'

export const Sound = define('Sound', {
  vary: num(4, 0, 15, 1, 'Pitch variation', 'Percent by which repeats of a sound differ'),
  voices: num(26, 8, 48, 1, 'Sounds at once', 'Above this the quietest gives way'),
  duck: num(0.45, 0, 1, 0.05, 'Music dips', 'How far big moments push the music down'),
  notes: num(1, 0, 2, 0.1, 'Rally notes', 'Loudness of the rising notes during a rally'),
  warnings: num(1, 0.3, 2, 0.1, 'Enemy warnings', 'Loudness of the sound before an attack'),
  muffle: num(520, 200, 4000, 20, 'Muffled music', 'Highest pitch left of the music in slow motion and menus'),
  far: num(700, 200, 2000, 50, 'Hearing distance', 'How far outside the screen a sound fades to half'),
})

export type BusName = 'effects' | 'music' | 'ambience' | 'ui'
export interface Play {
  gain?: number
  rate?: number
  pan?: number
  /** seconds from now */
  delay?: number
  /** ends this many seconds from now: played a little faster or slower, and later if it is still too short */
  fit?: number
  bus?: BusName
}
interface Voice { name: SoundName; source: AudioBufferSourceNode; gain: GainNode; loud: number }
interface Loop { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; level: number; rate: number; side: number }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const urlOf = (file: string): string => `${import.meta.env.BASE_URL}sounds/${file}.ogg`
const RATE = 48000 // what the files are stored at

export class Mixer {
  private ctx: AudioContext | null = null
  private buffers = new Map<string, AudioBuffer[]>()
  private songs: [AudioBuffer | null, AudioBuffer | null] = [null, null] // calm, intense
  private ready = false // both songs are decoded, or known to be missing
  private bus!: Record<BusName, GainNode>
  private master!: GainNode
  private ducker!: GainNode
  private muffler!: BiquadFilterNode // over the music
  private world!: BiquadFilterNode // over effects and ambience
  private shut = false
  private layers: [GainNode, GainNode] | null = null
  private blend = [-1, -1]
  private voices: Voice[] = []
  private loops = new Map<string, Loop>()
  private lastPick = new Map<string, number>()
  private last = new Map<string, { at: number; rate: number }>()
  private set: Record<BusName | 'master' | 'muffle', number> = { effects: -1, music: -1, ambience: -1, ui: -1, master: -1, muffle: 20000 }

  /** False until the player has clicked or pressed something, and in browsers without WebAudio. */
  get running(): boolean { return this.ctx?.state === 'running' }
  get active(): number { return this.voices.length }
  get now(): number { return this.ctx?.currentTime ?? 0 }

  /** Browsers keep sound off until the first press. Safe to call on every press. */
  unlock(): void {
    try {
      if (!this.ctx) this.build(new AudioContext({ latencyHint: 'interactive' }))
      if (this.ctx!.state !== 'running' && !document.hidden) void this.ctx!.resume().catch(() => {})
    } catch { /* no sound on this machine; the game goes on without it */ }
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx
    const gain = (to: AudioNode, value = 0): GainNode => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g }
    // Catches stacked hits. The browser's compressor adds about 4 dB of make-up gain by itself,
    // so with this threshold the very loudest moment ends just under full scale.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -7; limiter.knee.value = 3; limiter.ratio.value = 20
    limiter.attack.value = 0.001; limiter.release.value = 0.09
    limiter.connect(ctx.destination)
    this.master = gain(limiter)
    const filter = (to: AudioNode): BiquadFilterNode => {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.5; f.connect(to)
      return f
    }
    this.world = filter(this.master)
    this.bus = { effects: gain(this.world), music: gain(this.master), ambience: gain(this.world), ui: gain(this.master) }
    this.ducker = gain(this.bus.music, 1)
    this.muffler = filter(this.ducker)
    document.addEventListener('visibilitychange', () => {
      // A hidden tab stops the game loop, so the music must stop with it.
      if (document.hidden) void ctx.suspend().catch(() => {}); else void ctx.resume().catch(() => {})
    })
  }

  /** Fetches and decodes everything a little at a time. Whatever is missing or broken is simply not heard. */
  async load(): Promise<void> {
    if (typeof OfflineAudioContext === 'undefined') return
    // Decoding does not need the real context, which may not exist before the first press.
    const decoder = new OfflineAudioContext(2, 1, RATE)
    const get = async (file: string): Promise<AudioBuffer | null> => {
      try {
        const r = await fetch(urlOf(file))
        return r.ok ? await decoder.decodeAudioData(await r.arrayBuffer()) : null
      } catch { return null }
    }
    const todo: (() => Promise<void>)[] = []
    for (const name of SOUND_NAMES) for (let i = 1; i <= (FILES[name] ?? 0); i++) {
      todo.push(async () => { const b = await get(`${name}_${i}`); if (b) { const l = this.buffers.get(name) ?? []; l.push(b); this.buffers.set(name, l) } })
    }
    // The music is by far the largest, so it comes last and the hits are there first.
    // Both versions are needed before either starts, or they would not run in step.
    todo.push(async () => {
      this.songs = await Promise.all([FILES.music_calm ? get('music_calm_1') : null, FILES.music_fight ? get('music_fight_1') : null])
      this.ready = true
    })
    let next = 0
    const worker = async (): Promise<void> => { while (next < todo.length) await todo[next++]!() }
    await Promise.all([worker(), worker(), worker(), worker()])
  }

  private pick(name: SoundName): AudioBuffer | null {
    const list = this.buffers.get(name)
    if (!list?.length) return null
    let i = Math.floor(Math.random() * list.length)
    // Never the same recording twice in a row.
    if (list.length > 1 && i === this.lastPick.get(name)) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length
    this.lastPick.set(name, i)
    return list[i]!
  }

  has(name: SoundName): boolean { return !!this.buffers.get(name)?.length }

  play(name: SoundName, o: Play = {}): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    let def = sound(name)
    for (let n = 0; n < 4 && !this.has(name) && def.or; n++) { name = def.or; def = sound(name) }
    const loud = def.level * (o.gain ?? 1)
    if (loud < 0.004) return
    let at = ctx.currentTime + (o.delay ?? 0)
    // Two of the same within a few milliseconds only smear each other. Both balls at once are two pitches, and both are heard.
    const wish = o.rate ?? 1, before = this.last.get(name)
    if (before && Math.abs(at - before.at) < 0.018 && Math.abs(wish / before.rate - 1) < 0.04) return
    const buffer = this.pick(name)
    if (!buffer || !this.room(name, loud, def.same)) return
    this.last.set(name, { at, rate: wish })
    const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner()
    source.buffer = buffer
    let rate = clamp(wish * (1 + (Math.random() * 2 - 1) * (Sound.vary / 100) * (def.vary ?? 1)), 0.25, 4)
    if (o.fit) {
      rate = clamp(buffer.duration / o.fit, 0.8, 1.35)
      at += Math.max(0, o.fit - buffer.duration / rate)
    }
    source.playbackRate.value = rate
    gain.gain.value = loud
    pan.pan.value = clamp(o.pan ?? 0, -1, 1)
    source.connect(gain).connect(pan).connect(this.bus[o.bus ?? 'effects'])
    const voice: Voice = { name, source, gain, loud }
    this.voices.push(voice)
    source.onended = () => { this.forget(voice); pan.disconnect() }
    source.start(at)
  }

  /** Makes place for a new sound. False: it would be the quietest of too many, so it is not played. */
  private room(name: SoundName, loud: number, same: number): boolean {
    let count = 0, oldest: Voice | null = null, weakest: Voice | null = null
    for (const v of this.voices) {
      if (v.name === name) { count++; oldest ??= v }
      if (!weakest || v.loud < weakest.loud) weakest = v
    }
    if (count >= same && oldest) { this.stop(oldest); return true }
    if (this.voices.length < Sound.voices) return true
    if (!weakest || weakest.loud > loud) return false
    this.stop(weakest)
    return true
  }

  private forget(v: Voice): void { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1) }
  private stop(v: Voice): void {
    this.forget(v)
    const t = this.ctx!.currentTime
    // A short fade, because cutting a wave in the middle clicks.
    v.gain.gain.setTargetAtTime(0, t, 0.012)
    try { v.source.stop(t + 0.07) } catch { /* it had already ended */ }
  }

  /** A sound held for as long as something lasts. key tells apart two uses of the same recording. */
  loop(key: string, name: SoundName, level: number, rate = 1, pan = 0, bus: BusName = 'effects', soft = 0.05): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    let l = this.loops.get(key)
    if (!l) {
      if (level <= 0.001) return
      const buffer = this.pick(name)
      if (!buffer) return
      const source = ctx.createBufferSource(), gain = ctx.createGain(), p = ctx.createStereoPanner()
      source.buffer = buffer; source.loop = true; gain.gain.value = 0
      source.connect(gain).connect(p).connect(this.bus[bus])
      source.start(ctx.currentTime, Math.random() * buffer.duration)
      this.loops.set(key, l = { source, gain, pan: p, level: 0, rate: 1, side: 0 })
    }
    // Called every frame, so the audio thread is only bothered with changes that can be heard.
    const t = ctx.currentTime
    if (Math.abs(level - l.level) > 0.015 || (level === 0 && l.level !== 0)) { l.level = level; l.gain.gain.setTargetAtTime(level * sound(name).level, t, soft) }
    if (level === 0) return
    if (Math.abs(rate - l.rate) > 0.01) { l.rate = rate; l.source.playbackRate.setTargetAtTime(clamp(rate, 0.25, 4), t, 0.06) }
    if (Math.abs(pan - l.side) > 0.02) { l.side = pan; l.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.06) }
  }

  /** heat 0 is the calm version, 1 the fight. Both run in step all the time, so any blend is in time. */
  music(heat: number, level: number): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.ready) return
    if (!this.layers) {
      if (!this.songs[0] && !this.songs[1]) return
      const at = ctx.currentTime + 0.1
      this.layers = this.songs.map((buffer) => {
        const g = ctx.createGain()
        g.gain.value = 0; g.connect(this.muffler)
        if (buffer) {
          const s = ctx.createBufferSource()
          s.buffer = buffer; s.loop = true
          s.connect(g); s.start(at)
        }
        return g
      }) as [GainNode, GainNode]
    }
    // With only one of the two there, it plays through.
    const x = !this.songs[1] ? 0 : !this.songs[0] ? 1 : clamp(heat, 0, 1), t = ctx.currentTime
    if (Math.abs(x - this.blend[0]!) < 0.01 && level === this.blend[1]) return
    this.blend = [x, level]
    this.layers[0].gain.setTargetAtTime(Math.cos(x * Math.PI / 2) * level, t, 0.25)
    this.layers[1].gain.setTargetAtTime(Math.sin(x * Math.PI / 2) * level, t, 0.25)
  }

  /** Pushes the music down for a moment so that something else is heard. amount 0..1 of the full dip. */
  duck(amount: number, seconds: number): void {
    if (!this.ctx || !this.running) return
    const g = this.ducker.gain, t = this.ctx.currentTime
    g.cancelScheduledValues(t)
    g.setTargetAtTime(1 - Sound.duck * clamp(amount, 0, 1), t, 0.02)
    g.setTargetAtTime(1, t + seconds, 0.28)
  }

  private slider(key: BusName | 'master', value: number, node: GainNode): void {
    if (this.set[key] === value) return
    this.set[key] = value
    // Squared, so that the middle of a slider sounds like the middle.
    node.gain.setTargetAtTime(value ** 2, this.ctx!.currentTime, 0.03)
  }

  /** Follows the volume sliders at once, and closes the filter over the music (0 open .. 1 closed). all: over everything. */
  levels(muffled: number, all: boolean): void {
    const ctx = this.ctx
    if (!ctx) return
    const v = settings.volume
    this.slider('master', v.all, this.master)
    this.slider('effects', v.effects, this.bus.effects)
    this.slider('ui', v.effects, this.bus.ui)
    this.slider('music', v.music, this.bus.music)
    this.slider('ambience', v.ambience, this.bus.ambience)
    if (all !== this.shut) {
      this.shut = all
      this.world.frequency.setTargetAtTime(all ? Sound.muffle : 20000, ctx.currentTime, all ? 0.05 : 0.09)
    }
    const hz = 20000 * (Sound.muffle / 20000) ** clamp(muffled, 0, 1)
    if (Math.abs(this.set.muffle - hz) > this.set.muffle * 0.02) {
      // Closing is quick and opening slower, like coming up from under water.
      this.muffler.frequency.setTargetAtTime(hz, ctx.currentTime, hz < this.set.muffle ? 0.05 : 0.22)
      this.set.muffle = hz
    }
  }
}
