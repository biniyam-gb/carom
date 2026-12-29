// Everything on the page besides the game itself: the pause menu, the debug panel, the FPS readout.
import { settings } from '../settings.ts'
import type { World } from '../sim/types.ts'
import type { Input } from '../input/input.ts'
import { el, iconButton } from './controls.ts'
import { prepare } from './brush.ts'
import { Debug } from './debug.ts'
import { Menu, type UiSound } from './menu.ts'
import { later, loadSaved, saveSettings } from './store.ts'

export type { UiSound }

export interface UiHooks {
  onPause(): void
  onResume(): void
  onRetry(): void
  onSettings(): void // a setting changed: use the new values now
  sound(name: UiSound): void
  debug: { label: string; run(): void }[]
}

export interface UiInfo {
  fps: number
  ms: number // how long the last frame took to compute
  world: World
}

// After the menu closes the game stands for a blink, then runs up to full speed, so nobody is hit before they have found the balls again.
const STAND = 180, RUN_UP = 520 // milliseconds

export class Ui {
  paused = false
  private root = el('div', 'ui')
  private menu: Menu
  private debug: Debug
  private fps = el('div', 'fps')
  private corner: HTMLElement
  private count = 0 // presses seen
  private input: Input
  private hooks: UiHooks
  private since = -Infinity // when the game was resumed
  private next = 0
  private loading = document.getElementById('boot')
  /** Saves the settings, a moment after the last change. */
  save = later(saveSettings)

  constructor(hooks: UiHooks, input: Input) {
    this.hooks = hooks
    this.input = input
    loadSaved()
    input.rebound()
    prepare() // now, while the page loads, so the first pause does not stutter

    this.menu = new Menu(input, {
      resume: () => this.resume(),
      retry: () => { this.close(); this.since = -Infinity; hooks.onRetry() },
      sound: (name) => hooks.sound(name),
      changed: () => { this.save(); hooks.onSettings(); this.follow() },
    })
    this.debug = new Debug(hooks.debug, () => this.toggleDebug(), () => { if (this.paused) this.menu.focus() })
    this.corner = iconButton('tune', 'Debug (`)', () => { this.toggleDebug(); this.corner.blur(); if (this.paused) this.menu.focus() }, 'corner')
    this.corner.tabIndex = -1 // it has a key of its own, and Tab should not wander off the game
    this.follow()
    this.root.append(this.corner, this.fps, this.debug.root, this.menu.root)
    document.body.append(this.root)

    input.onMenuKey = (e) => this.menu.key(e)
    input.onMenuPad = (m) => this.menu.move(m)
    input.onDevice = () => this.menu.renamed()
    input.onPadLost = () => this.pause('The controller was disconnected.')
    addEventListener('keydown', (e) => {
      if (e.code !== 'Backquote' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
      e.preventDefault()
      this.toggleDebug()
    })
    // browsers also report a move when the page changes under a mouse that lies still
    addEventListener('pointermove', (e) => { if (this.corner.hidden && (e.movementX || e.movementY)) this.quiet(false) }, { passive: true })
    // nobody is playing a game they cannot see
    addEventListener('blur', () => this.pause())
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause() })
  }

  /** The settings that change the page itself. */
  private follow(): void {
    this.fps.hidden = !settings.showFps
    this.root.classList.toggle('contrast', settings.highContrast)
  }

  /** How fast time may run, 0..1: 0 while paused, and a short run-up after it. Multiply the frame's time by it. */
  get pace(): number {
    if (this.paused) return 0
    const t = (performance.now() - this.since - STAND) / RUN_UP
    return t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t)
  }

  /** note: a sentence about why, if it was not the player who asked. */
  pause(note = ''): void {
    if (this.paused || this.loading?.isConnected) return
    this.paused = true
    this.input.playing = false
    this.input.clear()
    this.quiet(false)
    this.root.classList.add('paused')
    this.menu.open(note)
    this.hooks.sound('open')
    this.hooks.onPause()
  }

  resume(): void {
    if (!this.paused) return
    this.close()
    this.since = performance.now()
    this.hooks.sound('close')
  }

  private close(): void {
    this.paused = false
    this.root.classList.remove('paused')
    this.menu.close()
    this.input.clear()
    this.input.playing = true
    this.hooks.onResume()
  }

  toggleDebug(): void {
    if (this.debug.open) this.debug.hide()
    else this.debug.show()
    this.root.classList.toggle('debugging', this.debug.open)
  }

  /** While the game is played the page has nothing over the canvas, not even a still button: the browser would blend it in
   *  again every frame. It comes back when the mouse moves. */
  private quiet(on: boolean): void {
    this.corner.hidden = on
    document.body.classList.toggle('playing', on) // hides the mouse pointer
  }

  /** Every frame, also while paused. */
  update(info: UiInfo): void {
    // the first frame is there, so the game runs
    if (this.loading) { this.loading.remove(); this.loading = null }
    if (this.count !== this.input.count) {
      this.count = this.input.count
      if (!this.corner.hidden) this.quiet(true)
    }
    if (!this.debug.open && !settings.showFps) return
    const now = performance.now()
    if (this.debug.open) this.debug.frame(now)
    if (now < this.next) return
    this.next = now + 250
    if (settings.showFps) this.fps.textContent = `${Math.round(info.fps)} FPS`
    if (this.debug.open) this.debug.readout(info)
  }
}
