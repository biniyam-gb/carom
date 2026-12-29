// The pause menu and its pages: Moves, Controls and Settings. The game stands still behind it.
import { DEFAULTS, SIDES, settings, type Action, type Settings } from '../settings.ts'
import { FIXED, isPad, keySlots, rebind, usable } from '../input/bindings.ts'
import type { Input, MenuMove } from '../input/input.ts'
import { adjust, amount, button, choice, el, iconButton, percent, slider, sureButton, toggle, type Control } from './controls.ts'
import { drawing, MOVES } from './moves.ts'
import { canSave } from './store.ts'

type Page = 'home' | 'moves' | 'controls' | 'settings'
export type UiSound = 'move' | 'pick' | 'back' | 'open' | 'close'

export interface MenuHooks {
  resume(): void
  retry(): void
  sound(name: UiSound): void
  changed(): void // a setting: use it and save it
}

const NAMES: Record<Action, string> = {
  inkJump: 'Ink jump', inkStrike: 'Ink strike', chalkJump: 'Chalk jump', chalkStrike: 'Chalk strike', freeze: 'Freeze', pause: 'Pause', retry: 'Try again',
}

export class Menu {
  readonly root = el('div', 'menu')
  private page: Page = 'home'
  private last: HTMLElement | null = null // where the focus was, to give it back
  private controls: Control[] = []
  private note: HTMLElement | null = null
  private stopCapture: (() => void) | null = null
  private input: Input
  private hooks: MenuHooks

  constructor(input: Input, hooks: MenuHooks) {
    this.input = input
    this.hooks = hooks
    this.root.hidden = true
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.addEventListener('focusin', (e) => { if (e.target instanceof HTMLElement) this.last = e.target })
    // The mouse moves the same single highlight as the keys, but only when it really moves: a page can also change under a still mouse.
    this.root.addEventListener('pointermove', (e) => {
      const at = e.target instanceof Element ? e.target : null
      if (e.buttons || this.stopCapture || !(e.movementX || e.movementY)) return
      const it = at?.closest<HTMLElement>('.btn, .chip') ?? at?.closest('.row')?.querySelector<HTMLElement>('.slider, .switch, .choice')
      if (it && it !== document.activeElement) it.focus({ preventScroll: true })
    })
    // clicking beside a control must not lose the highlight
    this.root.addEventListener('mousedown', (e) => {
      if (e.target instanceof Element && !e.target.closest('button, input, label, .choice')) e.preventDefault()
    })
  }

  open(note = ''): void {
    this.root.hidden = false
    this.show('home', note)
  }

  close(): void {
    this.stopCapture?.()
    this.root.hidden = true
    this.root.replaceChildren()
    this.page = 'home' // the next time opens on Resume
    this.controls = []
    this.last = null
  }

  /** Puts the highlight back, for instance after the mouse was used in the debug panel. */
  focus(): void { (this.last?.isConnected ? this.last : this.items()[0])?.focus() }

  // ---- moving around ----

  key(e: KeyboardEvent): void {
    const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, MenuMove>)[e.code]
    if (dir) { e.preventDefault(); this.move(dir) }
    else if (e.code === 'Tab') { e.preventDefault(); this.step(e.shiftKey ? -1 : 1) }
    // Not left to the browser: it would press on letting go of Space, and again and again while Enter is held.
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.press() }
    else if (e.repeat) return
    else if (e.code === 'Escape') { e.preventDefault(); this.back() }
    else if (this.input.actionOf(e.code) === 'pause') { e.preventDefault(); this.hooks.resume() }
  }

  move(m: MenuMove): void {
    if (m === 'back') this.back()
    else if (m === 'start') this.hooks.resume()
    else if (m === 'ok') this.press()
    else {
      const at = this.here()
      if (!at) return
      if (m === 'left' || m === 'right') {
        if (adjust(at, m === 'left' ? -1 : 1)) return
        this.go(this.beside(at, m))
      } else if (this.page === 'moves') {
        // nothing to choose there, only to read
        this.root.querySelector('.body')?.scrollBy({ top: m === 'up' ? -140 : 140, behavior: 'smooth' })
      } else if (this.page === 'controls') this.go(this.beside(at, m) ?? this.next(at, m === 'up' ? -1 : 1))
      else this.go(this.next(at, m === 'up' ? -1 : 1))
    }
  }

  private items(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]):not(:disabled), input, .choice')]
  }

  /** The highlighted control. If there is none, this makes one and returns null: the first key press only shows where you are. */
  private here(): HTMLElement | null {
    const at = document.activeElement
    if (at instanceof HTMLElement && this.root.contains(at)) return at
    this.focus()
    return null
  }

  private step(by: number): void { const at = this.here(); if (at) this.go(this.next(at, by)) }

  private next(at: HTMLElement, by: number): HTMLElement | undefined {
    const all = this.items()
    return all[(all.indexOf(at) + by + all.length) % all.length]
  }

  /** The nearest control on that side, for the page laid out as a grid. */
  private beside(at: HTMLElement, m: 'up' | 'down' | 'left' | 'right'): HTMLElement | undefined {
    const a = at.getBoundingClientRect(), ax = a.x + a.width / 2, ay = a.y + a.height / 2, flat = m === 'left' || m === 'right'
    let best: HTMLElement | undefined, least = Infinity
    for (const it of this.items()) {
      const r = it.getBoundingClientRect(), dx = r.x + r.width / 2 - ax, dy = r.y + r.height / 2 - ay
      const ahead = m === 'up' ? -dy : m === 'down' ? dy : m === 'left' ? -dx : dx, off = Math.abs(flat ? dy : dx)
      if (it === at || ahead < 6 || (flat && off > a.height / 2)) continue
      const far = ahead + off * (flat ? 4 : 0.6)
      if (far < least) { least = far; best = it }
    }
    return best
  }

  private go(it: HTMLElement | undefined): void {
    if (!it) return
    it.focus()
    it.scrollIntoView({ block: 'nearest' })
    this.hooks.sound('move')
  }

  private press(): void {
    const at = this.here()
    if (at instanceof HTMLButtonElement) at.click()
  }

  private back(): void {
    if (this.page === 'home') { this.hooks.resume(); return }
    this.hooks.sound('back')
    this.show('home')
  }

  // ---- pages ----

  private show(page: Page, note = ''): void {
    const from = this.page
    this.stopCapture?.()
    this.page = page
    this.controls = []
    this.last = null
    this.root.replaceChildren(page === 'home' ? this.home(note, from) : page === 'controls' ? this.controlsPage() : page === 'moves' ? this.movesPage() : this.settingsPage())
    this.fit()
    this.root.querySelector<HTMLElement>('.first')?.focus({ preventScroll: true })
  }

  private home(note: string, from: Page): HTMLElement {
    const go = (page: Page) => () => { this.hooks.sound('pick'); this.show(page) }
    const items: [string, () => void, boolean][] = [
      ['Resume', () => this.hooks.resume(), from === 'home'],
      ['Try again', () => this.hooks.retry(), false],
      ...(SIDES ? [] : [['Moves', go('moves'), from === 'moves'] as [string, () => void, boolean]]),
      ['Controls', go('controls'), from === 'controls'],
      ['Settings', go('settings'), from === 'settings'],
    ]
    const box = el('div', 'home', el('i', 'margin'), el('h1', '', 'Paused'))
    if (note) box.append(el('p', 'notice', note))
    for (const [label, run, first] of items) box.append(button(label, run, first ? 'big first' : 'big'))
    this.root.setAttribute('aria-label', 'Paused')
    return box
  }

  private sheet(title: string, cls: string, body: Node[], reset?: HTMLElement): HTMLElement {
    this.note = el('p', 'note')
    this.note.setAttribute('role', 'status')
    this.root.setAttribute('aria-label', title)
    const page = el('div', `sheet ${cls}`, el('header', '', iconButton('back', 'Back', () => this.back()), el('h1', '', title)), el('div', 'body', ...body))
    if (reset) page.append(el('footer', '', this.note, reset))
    return page
  }

  private say(text: string, ask = false): void {
    if (!this.note) return
    this.note.textContent = text
    this.note.classList.toggle('ask', ask)
  }

  // ---- moves ----

  private movesPage(): HTMLElement {
    const key = (a: Action) => el('span', `chip${this.input.usingPad ? ' pad' : ''} ${a.startsWith('ink') ? 'of-ink' : 'of-chalk'}`, el('span', '', this.input.keyName(a)))
    const page = this.sheet('Moves', 'moves', MOVES.map((m) => {
      const pic = el('i', 'drawn')
      pic.style.backgroundImage = drawing(m.name)
      const [ink, chalk]: Action[] = m.press === 'jump' ? ['inkJump', 'chalkJump'] : ['inkStrike', 'chalkStrike']
      return el('section', 'move', pic, el('div', '', el('h2', '', m.name), el('p', '', m.how()), el('div', 'press', key(ink!), m.both ? 'and' : 'or', key(chalk!), m.both ? 'together' : '')))
    }))
    page.querySelector('.btn')!.classList.add('first')
    return page
  }

  // ---- controls ----

  private controlsPage(focus = 'inkJump:0'): HTMLElement {
    const chip = (a: Action, code: string | null, pad: boolean, i: number): HTMLElement => {
      const whose = a.startsWith('ink') ? ' of-ink' : a.startsWith('chalk') ? ' of-chalk' : ''
      const b = el('button', `chip${pad ? ' pad' : ''}${whose}`, el('span', '', code ? this.input.label(code) : 'Add'))
      b.type = 'button'
      b.dataset.slot = `${a}:${i}`
      b.classList.toggle('empty', !code)
      b.setAttribute('aria-label', `${NAMES[a]}, ${pad ? 'controller' : 'keyboard'}: ${code ? b.textContent : 'nothing'}`)
      if (focus === b.dataset.slot) b.classList.add('first')
      b.addEventListener('click', () => this.ask(b, a, code, pad))
      return b
    }
    const line = (a: Action, label: string): HTMLElement => {
      const codes = settings.bindings[a], keys = codes.filter((c) => !isPad(c) && c !== FIXED), n = keySlots(a), group = el('div', 'keys')
      if (a === 'pause') { const f = el('div', 'chip fixed', this.input.label(FIXED)); f.title = 'Always pauses'; group.append(f) }
      for (let i = 0; i < n; i++) group.append(chip(a, keys[i] ?? null, false, i))
      return el('div', 'line', el('span', 'what', label), group, el('div', 'pads', chip(a, codes.find(isPad) ?? null, true, n)))
    }
    const heads = () => el('div', 'line heads', el('span', 'what'), el('span', 'keys', 'Keyboard'), el('span', 'pads', 'Controller'))
    const ball = (name: string, hand: string, cls: string, jump: Action, strike: Action) => el('section', `ball ${cls}`,
      el('div', 'who', el('i', 'drawn'), el('div', '', el('h2', '', name), el('small', '', hand))),
      heads(), line(jump, SIDES ? 'High' : 'Jump'), line(strike, SIDES ? 'Flat' : 'Strike'))

    return this.sheet('Controls', 'controls', [
      el('div', 'two', ball('Ink', 'Left hand', 'ink', 'inkJump', 'inkStrike'), ball('Chalk', 'Right hand', 'chalk', 'chalkJump', 'chalkStrike')),
      el('section', 'both',
        el('div', '', line('freeze', NAMES.freeze), el('small', '', 'Time stands still while you give both balls their orders.')),
        el('div', '', line('pause', NAMES.pause), line('retry', NAMES.retry))),
    ], sureButton('Reset to defaults', () => 'Reset all keys?', () => {
      settings.bindings = structuredClone(DEFAULTS.bindings)
      this.rebuilt(null)
      this.say('All keys are back to the defaults.')
    }))
  }

  /** Shows the page again after bindings changed, with the highlight where it was. */
  private rebuilt(slot: string | null): void {
    this.input.rebound()
    this.hooks.changed()
    this.replace(this.controlsPage(slot ?? ''))
  }

  /** The same page drawn again: it does not come in anew, and stays scrolled to where it was. */
  private replace(page: HTMLElement): void {
    const top = this.root.querySelector('.body')?.scrollTop ?? 0
    page.classList.add('still')
    this.root.replaceChildren(page)
    page.querySelector('.body')!.scrollTop = top
    this.fit()
    ;(page.querySelector<HTMLElement>('.first') ?? page.querySelector<HTMLElement>('footer .btn'))?.focus({ preventScroll: true })
  }

  /** Long names such as Num Enter go on two lines or are set smaller, so every key keeps its size. */
  private fit(): void {
    const texts = [...this.root.querySelectorAll<HTMLElement>('.chip span')]
    for (const t of texts) { t.style.fontSize = ''; t.className = '' }
    const sizes = texts.map((t) => (t.parentElement!.clientWidth - 6) / t.offsetWidth)
    texts.forEach((t, i) => {
      if (sizes[i]! >= 1) return
      if (sizes[i]! < 0.85 && t.textContent!.includes(' ')) t.className = 'wrap'
      else t.style.fontSize = `${sizes[i]!.toFixed(2)}em`
    })
  }

  /** Waits for the new key or button. */
  private ask(b: HTMLButtonElement, a: Action, old: string | null, pad: boolean): void {
    this.stopCapture?.()
    this.hooks.sound('pick')
    const what = pad ? 'button on the controller' : 'key', name = NAMES[a], text = b.querySelector('span')!, was = text.textContent
    b.classList.add('asking')
    text.textContent = '…'
    this.say(`Press a ${what} for ${name}. Esc cancels.`, true)

    const stop = () => {
      this.stopCapture = null
      this.input.capture(null)
      clearTimeout(timer)
      removeEventListener('pointerdown', elsewhere, true)
      b.classList.remove('asking')
      text.textContent = was
      this.say('')
    }
    const elsewhere = (e: Event) => { if (!(e.target instanceof Node && b.contains(e.target))) stop() }
    // with only a controller in hand there is no Esc, so the question also goes away by itself
    const timer = setTimeout(stop, 8000)
    addEventListener('pointerdown', elsewhere, true)
    this.stopCapture = stop

    this.input.capture((code) => {
      if (code === 'Escape') { stop(); this.hooks.sound('back'); return }
      if (isPad(code) !== pad) { this.say(`This place is for a ${what}. Esc cancels.`, true); return }
      if (!usable(code)) { this.say(`${this.input.label(code)} cannot be used. Press another ${what}, or Esc to cancel.`, true); return }
      stop()
      const { from, got } = rebind(settings.bindings, a, old, code), label = this.input.label(code)
      this.rebuilt(b.dataset.slot!)
      this.hooks.sound('pick')
      if (!from) this.say(`${name} is now ${label}.`)
      else if (got) this.say(`${name} is now ${label}. ${NAMES[from]} had it and got ${this.input.label(got)} instead.`)
      else {
        const left = settings.bindings[from].some((c) => isPad(c) === pad)
        this.say(`${name} is now ${label}. ${NAMES[from]} had it and ${left ? 'keeps its other key' : pad ? 'has no button now' : 'has no key now'}.`)
      }
    })
  }

  /** Other device or other layout: the names on the page may be wrong now. */
  renamed(): void {
    if (this.root.hidden || this.stopCapture) return
    if (this.page === 'moves') this.replace(this.movesPage())
    for (const b of this.root.querySelectorAll<HTMLElement>('.chip[data-slot]')) this.rename(b)
    this.fit()
  }

  private rename(b: HTMLElement): void {
    const [a, i] = b.dataset.slot!.split(':') as [Action, string], codes = settings.bindings[a]
    const code = b.classList.contains('pad') ? codes.find(isPad) : codes.filter((c) => !isPad(c) && c !== FIXED)[+i]
    if (code) b.querySelector('span')!.textContent = this.input.label(code)
  }

  // ---- settings ----

  private settingsPage(): HTMLElement {
    const { sound } = this.hooks, changed = () => this.hooks.changed()
    const add = (c: Control) => { this.controls.push(c); return c.row }
    type Flags = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
    const flag = (key: Flags, label: string, tip = '') =>
      add(toggle({ label, tip, get: () => settings[key], set: (v) => { settings[key] = v; changed(); sound('pick') } }))
    const part = (label: string, o: Record<string, number>, key: string, more: { min?: number; tip?: string; show?: (v: number) => string; done?: () => void } = {}) =>
      add(slider({ label, tip: more.tip, min: more.min ?? 0, max: 1, step: 0.05, show: more.show ?? amount, done: more.done,
        get: () => o[key]!, set: (v) => { o[key] = v; changed() } }))
    const all = settings as unknown as Record<string, number>, volume = settings.volume
    const hear = () => sound('pick')

    const parts = [
      el('div', 'column',
        section('Sound',
          part('Everything', volume, 'all', { done: hear }), part('Effects', volume, 'effects', { done: hear }),
          part('Music', volume, 'music'), part('Ambience', volume, 'ambience')),
        section('Assists',
          add(choice({ label: 'Difficulty', options: { gentle: 'Gentle', normal: 'Normal', hard: 'Hard' }, get: () => settings.level,
            set: (v) => { settings.level = v; changed(); sound('pick'); this.say('The difficulty changes with your next try.') } })),
          part('Game speed', all, 'speed', { min: 0.5, show: percent }),
          flag('slowTelegraphs', 'Longer warnings', 'Enemies take half again as long before they attack'),
          flag('aim', 'Aim help', 'A launch that nearly lines up with an enemy goes straight at it'),
          flag('invincible', 'Cannot be hurt'))),
      el('div', 'column',
        section('Comfort',
          part('Screen shake', all, 'shake'), part('Flashing', all, 'flash'),
          flag('slowMotion', 'Slow motion on hits'),
          part('Rumble', all, 'rumble', { done: () => this.input.rumble(0.5, 0.5, 120) }),
          flag('numbers', 'Damage numbers'),
          add(choice({ label: 'Aiming line', tip: 'At rest: only while the balls lie still or time is slow', options: { always: 'Always', slow: 'At rest', off: 'Off' },
            get: () => settings.preview, set: (v) => { settings.preview = v; changed(); sound('pick') } })),
          flag('highContrast', 'High contrast', 'Thicker outlines and a plainer background'),
          flag('prompts', 'Button hints')),
        section('Picture',
          part('Resolution', all, 'resolution', { min: 0.5, show: percent, tip: 'Lower is faster on a slow computer' }),
          flag('showFps', 'Show FPS'))),
    ]
    const page = this.sheet('Settings', 'settings', parts, sureButton('Reset to defaults', () => 'Reset all settings?', () => {
      const { bindings: _, volume: v, ...rest } = structuredClone(DEFAULTS)
      Object.assign(volume, v)
      Object.assign(settings, rest)
      changed()
      for (const c of this.controls) c.refresh()
      this.say('All settings are back to the defaults. Your keys stay as they are.')
    }))
    this.controls[0]!.item.classList.add('first')
    if (!canSave) this.say('This browser does not let the game save settings. They last until you close the page.')
    return page
  }
}

const section = (title: string, ...rows: HTMLElement[]): HTMLElement => el('section', '', el('h2', '', title), ...rows)
