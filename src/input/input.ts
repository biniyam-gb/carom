// Keyboard and controller. One physical press is exactly one Press: holding does nothing, letting go does nothing.
import { ACTIONS, settings, type Action } from '../settings.ts'
import type { Press, SimEvent } from '../sim/types.ts'
import { FIXED, isPad } from './bindings.ts'
import { codeName, learnKey, padBrand, readLayout, type PadBrand } from './names.ts'

export type MenuMove = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start'

/** True while the key belongs to a text field and not to the game. */
export function isTyping(t: EventTarget | null): boolean {
  if (t instanceof HTMLInputElement) return !/^(range|checkbox|radio|button)$/.test(t.type)
  return t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)
}

const PAD = Array.from({ length: 16 }, (_, i) => `Pad${i}`)
const MOVES: Record<number, MenuMove> = { 0: 'ok', 1: 'back', 9: 'start' }
const DIRS: MenuMove[] = ['up', 'down', 'left', 'right'] // the d-pad, buttons 12 to 15

// A trigger is a press once it is a third of the way in, and ready again only when nearly let go.
// The gap keeps a trembling finger from pressing twice.
const TRIGGER_ON = 0.35, TRIGGER_OFF = 0.2
const STICK_ON = 0.6, STICK_OFF = 0.35
const REPEAT_FIRST = 380, REPEAT_NEXT = 110 // milliseconds, only for moving through menus

interface PadState {
  down: Uint8Array
  dir: number // which way the menu is being moved, -1 = none
  dirAt: number // when it moves again
  rested: boolean // the stick has been seen in the middle; some devices pose as controllers with a stuck axis
}

interface Vibrator {
  playEffect?(type: string, o: { duration: number; strongMagnitude: number; weakMagnitude: number }): Promise<unknown>
  pulse?(value: number, duration: number): Promise<unknown>
}

export class Input {
  usingPad = false
  /** False while a menu is open: nothing reaches the game then. The ui switches it. */
  playing = true
  /** Presses given to the game so far. */
  count = 0

  onPadLost: (() => void) | null = null // the controller in use was unplugged
  onDevice: (() => void) | null = null // names changed: other device, other layout
  onMenuKey: ((e: KeyboardEvent) => void) | null = null
  onMenuPad: ((m: MenuMove) => void) | null = null

  private queue: { press: Press; t: number }[] = []
  private asked = { pause: false, retry: false }
  private held = new Set<string>()
  private actions = new Map<string, Action>()
  private names = {} as Record<Action, string>
  private waiting: ((code: string) => void) | null = null

  private pads = new Map<number, PadState>()
  private pad = -1 // the controller used last
  private brand: PadBrand = 'other'
  private timer = 0
  private lookAt = 0
  private rumbleEnd = 0
  private rumbleWeight = 0

  constructor() {
    this.rebound()
    readLayout(() => this.rename())
    // capture: the game hears a key before any button on the page can react to it
    addEventListener('keydown', (e) => this.keydown(e), true)
    addEventListener('keyup', (e) => {
      this.held.delete(e.code)
      // a Mac never reports the release of keys pressed together with its command key
      if (e.code.startsWith('Meta')) this.held.clear()
    }, true)
    addEventListener('pointerdown', () => this.device(false), true)
    const away = () => { this.held.clear(); this.clear() }
    addEventListener('blur', away)
    addEventListener('focus', away)
    document.addEventListener('visibilitychange', away)
    addEventListener('gamepadconnected', () => this.poll(performance.now()))
    addEventListener('gamepaddisconnected', (e) => this.lost(e.gamepad.index))
  }

  // ---- what the game asks ----

  /** Every press since the last call, oldest first. With `upTo` (performance.now time) later ones stay for the next step. */
  drain(upTo = Infinity): Press[] {
    let n = 0
    while (n < this.queue.length && this.queue[n]!.t <= upTo) n++
    return n ? this.queue.splice(0, n).map((q) => q.press) : NONE
  }

  /** True once for each time it was asked for. */
  take(a: 'pause' | 'retry'): boolean {
    const was = this.asked[a]
    this.asked[a] = false
    return was
  }

  /** The key or button for an action on the device in use. Cheap: may be called every frame. */
  keyName(a: Action): string { return this.names[a] }

  /** The name of any key or button, as printed on this keyboard or controller. */
  label(code: string): string { return codeName(code, this.brand) }

  /** Call every frame, also while paused: controllers have to be asked. */
  update(_dt: number): void {
    const now = performance.now()
    if (this.pads.size) this.poll(now)
    // a controller that was plugged in before the page loaded may not announce itself
    else if (now > this.lookAt) { this.lookAt = now + 1000; this.poll(now) }
  }

  /** Forgets everything not yet used. A button that is down right now has to be let go first. */
  clear(): void {
    this.queue.length = 0
    this.asked.pause = this.asked.retry = false
    this.poll(performance.now(), true)
  }

  // ---- what the menus ask ----

  /** Bindings were changed: look them up again. */
  rebound(): void {
    this.actions.clear()
    for (const a of ACTIONS) for (const code of settings.bindings[a]) this.actions.set(code, a)
    this.actions.set(FIXED, 'pause')
    this.rename()
  }

  /** Hands the next key or button to `got` instead of the game or the menu, until called with null. */
  capture(got: ((code: string) => void) | null): void { this.waiting = got }

  /** Which action a key or button does. */
  actionOf(code: string): Action | undefined { return this.actions.get(code) }

  // ---- keyboard ----

  private keydown(e: KeyboardEvent): void {
    const code = e.code
    if (!code || code === 'Unidentified' || e.isComposing) return
    // both checks: some systems repeat a held key without saying so
    const again = e.repeat || this.held.has(code)
    this.held.add(code)

    if (this.waiting) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!again) { learnKey(e); this.waiting(code) }
      return
    }
    if (isTyping(e.target)) return
    if (!again) {
      if (learnKey(e)) this.rename()
      this.device(false)
    }
    if (!this.playing) { this.onMenuKey?.(e); return }
    // Ctrl+R and friends stay with the browser. None of these keys can be bound, so no press is lost.
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const a = this.actions.get(code)
    if (!a) return
    e.preventDefault()
    if (!again) this.press(a, e.timeStamp)
  }

  private press(a: Action, t: number): void {
    this.count++
    if (a === 'pause' || a === 'retry') this.asked[a] = true
    else this.queue.push({ press: a, t })
  }

  // ---- controller ----

  private poll(now: number, adopt = false): void {
    const list = navigator.getGamepads?.()
    if (!list) return
    let any = false
    for (let i = 0; i < list.length; i++) {
      const pad = list[i]
      if (!pad?.connected) continue
      any = true
      let s = this.pads.get(pad.index)
      // a controller usually shows up because a button was pressed; that press is not meant for the game
      const first = !s
      if (!s) this.pads.set(pad.index, s = { down: new Uint8Array(16), dir: -1, dirAt: 0, rested: false })
      this.read(pad, s, now, adopt || first)
    }
    if (this.pad >= 0 && !list[this.pad]?.connected) this.lost(this.pad)
    // Asking only once a frame would miss a quick tap when frames are slow, so a timer asks in between.
    if (any && !this.timer) this.timer = window.setInterval(() => this.poll(performance.now()), 8)
    else if (!any && this.timer) { clearInterval(this.timer); this.timer = 0; this.pads.clear() }
  }

  /** adopt: take over what is down now without treating it as a press. */
  private read(pad: Gamepad, s: PadState, now: number, adopt: boolean): void {
    const n = Math.min(16, pad.buttons.length)
    for (let i = 0; i < n; i++) {
      const b = pad.buttons[i]!, was = s.down[i] === 1
      const on = i === 6 || i === 7 ? b.value > (was ? TRIGGER_OFF : TRIGGER_ON) : b.pressed
      if (on === was) continue
      s.down[i] = on ? 1 : 0
      if (!on || adopt) continue
      this.used(pad)
      if (this.waiting) this.waiting(PAD[i]!)
      else if (!this.playing) { const m = MOVES[i]; if (m) this.onMenuPad?.(m) }
      else { const a = this.actions.get(PAD[i]!); if (a) this.press(a, now) }
    }

    // the d-pad and the left stick move through menus
    const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0, far = Math.max(Math.abs(x), Math.abs(y))
    if (far < STICK_OFF) s.rested = true
    let dir = -1
    for (let i = 0; i < 4; i++) if (s.down[12 + i]) dir = i
    if (dir < 0 && s.rested && far > (s.dir < 0 ? STICK_ON : STICK_OFF)) dir = Math.abs(y) >= Math.abs(x) ? (y < 0 ? 0 : 1) : (x < 0 ? 2 : 3)
    if (dir !== s.dir) {
      s.dir = dir
      s.dirAt = now + REPEAT_FIRST
      if (dir >= 0 && !adopt) this.move(pad, dir)
    } else if (dir >= 0 && now >= s.dirAt) {
      s.dirAt = now + REPEAT_NEXT
      if (!adopt) this.move(pad, dir)
    }
  }

  private move(pad: Gamepad, dir: number): void {
    if (this.playing || this.waiting) return
    this.used(pad)
    this.onMenuPad?.(DIRS[dir]!)
  }

  private used(pad: Gamepad): void {
    const brand = padBrand(pad.id), changed = brand !== this.brand
    this.pad = pad.index
    this.brand = brand
    if (this.usingPad && changed) this.rename()
    this.device(true)
  }

  private lost(index: number): void {
    this.pads.delete(index)
    if (this.pad !== index) return
    this.pad = -1
    if (!this.usingPad) return
    this.device(false)
    this.onPadLost?.()
  }

  private device(pad: boolean): void {
    if (this.usingPad === pad) return
    this.usingPad = pad
    this.rename()
  }

  private rename(): void {
    for (const a of ACTIONS) {
      const codes = settings.bindings[a]
      // no button for it on this device: name the other one rather than nothing
      const code = codes.find((c) => isPad(c) === this.usingPad) ?? codes[0]
      this.names[a] = code ? this.label(code) : '?'
    }
    this.onDevice?.()
  }

  // ---- rumble ----

  /** Short, and each with its own weight: the low motor is heavy, the high motor is sharp. */
  event(e: SimEvent): void {
    if (!this.usingPad) return
    switch (e.type) {
      case 'launch': this.rumble(0.12 + 0.3 * e.power, 0.25 + 0.35 * e.power, 45 + 30 * e.power); break
      case 'clash': this.rumble(0.95, 0.7, 150); break
      case 'hit': this.rumble(0.2 + 0.45 * e.size, 0.3 + 0.3 * e.size, 55 + 50 * e.size); break
      case 'armor': this.rumble(0, 0.55, 40); break
      case 'kill': this.rumble(0.55 + 0.35 * e.overkill, 0.5, e.last ? 220 : 120); break
      case 'parry': if (e.perfect) this.rumble(0.15, 1, 70); else this.rumble(0.1, 0.4, 45); break
      case 'hurt': this.rumble(0.85, 0.25, 190); break
      case 'move': if (e.name === 'shock') this.rumble(0.9, 0.35, 130); else if (e.name === 'release') this.rumble(0.5, 0.7, 90); else this.rumble(0.15, 0.55, 60); break
      case 'down': this.rumble(1, 0.6, 380); break
      case 'order': if (e.on) this.rumble(0, 0.35, 25); break
    }
  }

  /** strong and weak 0..1, before the player's own setting. */
  rumble(strong: number, weak: number, ms: number): void {
    const scale = settings.rumble
    if (!this.usingPad || scale <= 0) return
    const now = performance.now(), weight = strong * 2 + weak
    // a light tap must not cut a heavy blow short
    if (now < this.rumbleEnd && weight < this.rumbleWeight) return
    const pad = navigator.getGamepads()[this.pad] as (Gamepad & { vibrationActuator?: Vibrator; hapticActuators?: Vibrator[] }) | null | undefined
    const motor = pad?.vibrationActuator ?? pad?.hapticActuators?.[0]
    if (!motor) return
    this.rumbleEnd = now + ms
    this.rumbleWeight = weight
    const done = motor.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong * scale, weakMagnitude: weak * scale })
      ?? motor.pulse?.(Math.max(strong, weak) * scale, ms)
    done?.catch(() => { /* a controller without motors */ })
  }
}

const NONE: Press[] = []
