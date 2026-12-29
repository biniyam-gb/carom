// The debug panel. It never pauses the game. It builds itself from the groups in tuning.ts.
import { changedValues, groups, resetValues, type Group, type Num, type Spec } from '../tuning.ts'
import type { World } from '../sim/types.ts'
import { isTyping } from '../input/input.ts'
import { button, choice, el, icon, iconButton, slider, sureButton, toggle, type Control } from './controls.ts'
import { later, loadPanel, savePanel, saveTuning } from './store.ts'

const SAMPLES = 100 // frames in the graph
const TALL = 40 // milliseconds at the top of the graph

interface Row { group: Group; key: string; words: string; box: HTMLElement; control: Control; undo: HTMLElement }
interface Fold { group: Group; box: HTMLElement; head: HTMLButtonElement; count: HTMLElement; list: HTMLElement; rows: Row[] }

/** As many decimals as one step needs. */
const decimals = (s: Num): number => Math.min(4, (String(s.step).split('.')[1] ?? '').length)

export class Debug {
  readonly root = el('aside', 'debug')
  open = false
  private built = 0 // how many groups were there when it was built
  private folds: Fold[] = []
  private unfolded = loadPanel()
  private actions = el('div', 'actions')
  private body = el('div', 'body')
  private find = el('input', 'find')
  private none = el('p', 'none', 'Nothing has that name.')
  private fps = el('b')
  private work = el('span')
  private state = el('p', 'state')
  private line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  private copy: HTMLButtonElement
  private reset: HTMLButtonElement
  private times = new Float32Array(SAMPLES)
  private at = 0
  private before = 0
  private save = later(saveTuning)
  private list: { label: string; run(): void }[]
  private released: () => void

  /** released: the mouse is done here, the keys belong to the game (or the menu) again. */
  constructor(list: { label: string; run(): void }[], close: () => void, released: () => void) {
    this.list = list
    this.released = released
    this.root.hidden = true
    this.root.setAttribute('aria-label', 'Debug')

    this.find.type = 'search'
    this.find.placeholder = 'Search'
    this.find.spellcheck = false
    this.find.setAttribute('aria-label', 'Search the values')
    this.find.addEventListener('input', () => this.filter())
    this.find.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.find.value) { this.find.value = ''; this.filter() }
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); this.find.blur(); this.released() }
    })

    // An svg, not a canvas: a second canvas once cost a whole game its frame rate on the client's laptop.
    const graph = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), goal = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    graph.setAttribute('viewBox', `0 0 ${SAMPLES} ${TALL}`)
    graph.setAttribute('preserveAspectRatio', 'none')
    graph.setAttribute('aria-hidden', 'true')
    goal.setAttribute('d', `M0 ${TALL - 1000 / 60}H${SAMPLES}`)
    goal.setAttribute('class', 'goal')
    graph.append(goal, this.line)
    const time = el('div', 'time', el('div', '', this.fps, this.work), graph)
    time.title = 'ms: the work in one frame. Graph: the time from frame to frame, dashed at 60 FPS'

    this.copy = button('Copy changes', () => this.copied(), 'small')
    this.reset = sureButton('Reset all', () => `Reset ${this.changes()}?`, () => { resetValues(); this.changed() }, 'small')
    this.root.append(
      el('header', '', el('h1', '', 'Debug'), time, iconButton('close', 'Close (`)', close, 'small')),
      this.find, this.body, el('footer', '', this.copy, this.reset))

    // After a click or a drag the focus goes back at once, so a Space that follows plays instead of pressing the same button again.
    this.root.addEventListener('click', () => this.release())
    // A drag may end outside the panel and then there is no click. Later than pointerup, or the slider would not finish its move.
    this.root.addEventListener('pointerdown', () => addEventListener('pointerup', () => setTimeout(() => this.release()), { once: true, capture: true }))
  }

  show(): void {
    this.open = true
    this.before = 0
    if (this.built !== groups.length) this.build()
    this.actions.replaceChildren(...this.list.map((a) => button(a.label, () => { a.run(); this.changed() }, 'small')))
    this.actions.hidden = !this.list.length
    this.root.hidden = false
    this.refresh()
  }

  hide(): void {
    this.open = false
    this.root.hidden = true
    this.release()
  }

  /** Every frame while open. Only notes the time; nothing on the page changes. */
  frame(now: number): void {
    if (this.before) { this.times[this.at] = now - this.before; this.at = (this.at + 1) % SAMPLES }
    this.before = now
  }

  /** A few times a second. */
  readout(info: { fps: number; ms: number; world: World }): void {
    this.fps.textContent = `${Math.round(info.fps)} FPS`
    this.work.textContent = `${info.ms.toFixed(1)} ms`
    let d = ''
    for (let i = 0; i < SAMPLES; i++) d += `${i ? 'L' : 'M'}${i} ${(TALL - Math.min(TALL, this.times[(this.at + i) % SAMPLES]!)).toFixed(1)}`
    this.line.setAttribute('d', d)
    const [ink, chalk] = info.world.balls, n = info.world.enemies.length, s = info.world.shots.length
    this.state.textContent = `Speed: Ink ${Math.round(Math.hypot(ink.vx, ink.vy))}, Chalk ${Math.round(Math.hypot(chalk.vx, chalk.vy))}\n${n} ${n === 1 ? 'enemy' : 'enemies'}, ${s} ${s === 1 ? 'shot' : 'shots'}`
    this.refresh() // a button above may have changed values
  }

  // ---- building ----

  private build(): void {
    this.built = groups.length
    this.folds = groups.map((group, i) => {
      const count = el('span', 'count'), list = el('div', 'list')
      const head = el('button', '', icon('fold'), el('span', '', group.name), count)
      head.type = 'button'
      const fold: Fold = { group, head, count, list, rows: [], box: el('section', '', head, list) }
      head.addEventListener('click', () => {
        this.unfolded[group.name] = head.getAttribute('aria-expanded') !== 'true'
        savePanel(this.unfolded)
        this.expand(fold, this.unfolded[group.name]!)
      })
      this.expand(fold, this.unfolded[group.name] ?? i === 0)
      return fold
    })
    this.body.replaceChildren(this.actions, this.state, ...this.folds.map((f) => f.box), this.none)
    this.filter()
  }

  private expand(f: Fold, open: boolean): void {
    f.head.setAttribute('aria-expanded', String(open))
    f.list.hidden = !open
    if (!open) return
    this.fill(f)
    for (const r of f.rows) this.mark(r)
  }

  /** The rows of a group are made when it is first opened. */
  private fill(f: Fold): void {
    if (f.rows.length) return
    for (const key in f.group.specs) {
      const r = this.row(f.group, key, f.group.specs[key]!)
      f.rows.push(r)
      f.list.append(r.box)
    }
  }

  private row(group: Group, key: string, s: Spec): Row {
    const get = () => group.values[key], set = (v: number | boolean | string) => { group.values[key] = v; this.changed() }
    const tip = s.tip ? `${s.tip}\n${group.name}.${key}` : `${group.name}.${key}`
    const control = s.kind === 'num'
      ? slider({ label: s.label, tip, min: s.min, max: s.max, step: s.step, typed: true, show: (v) => String(+v.toFixed(decimals(s))), get: () => get() as number, set })
      : s.kind === 'flag' ? toggle({ label: s.label, tip, get: () => get() as boolean, set })
        : choice({ label: s.label, tip, options: s.options, get: () => get() as string, set })
    const undo = iconButton('reset', `Back to ${s.kind === 'num' ? s.value : s.kind === 'flag' ? (s.value ? 'on' : 'off') : s.options[s.value]}`, () => set(s.value), 'tiny')
    control.row.append(undo)
    return { group, key, words: `${s.label} ${s.tip} ${group.name} ${key}`.toLowerCase(), box: control.row, control, undo }
  }

  // ---- keeping it true ----

  private changes(): number { return Object.keys(changedValues()).length }

  private changed(): void { this.save(); this.refresh() }

  private mark(r: Row): void {
    r.control.refresh()
    const is = r.group.values[r.key] !== r.group.specs[r.key]!.value
    if (r.box.classList.contains('changed') !== is) r.box.classList.toggle('changed', is)
  }

  private refresh(): void {
    let all = 0
    for (const f of this.folds) {
      let n = 0
      for (const k in f.group.specs) if (f.group.values[k] !== f.group.specs[k]!.value) n++
      all += n
      const text = n ? String(n) : ''
      if (f.count.textContent !== text) { f.count.textContent = text; f.count.title = n ? `${n} changed` : '' }
      if (!f.list.hidden) for (const r of f.rows) this.mark(r)
    }
    if (this.reset.disabled !== !all) this.copy.disabled = this.reset.disabled = !all
  }

  private filter(): void {
    const words = this.find.value.toLowerCase().split(/\s+/).filter(Boolean)
    let any = false
    for (const f of this.folds) {
      if (!words.length) {
        for (const r of f.rows) r.box.hidden = false
        f.box.hidden = false
        this.expand(f, this.unfolded[f.group.name] ?? f === this.folds[0])
        any = true
        continue
      }
      this.fill(f)
      let some = false
      for (const r of f.rows) {
        const fits = words.every((w) => r.words.includes(w))
        r.box.hidden = !fits
        some ||= fits
      }
      f.box.hidden = !some
      this.expand(f, some)
      any ||= some
    }
    this.none.hidden = any
    this.actions.hidden = this.state.hidden = words.length > 0 // while searching only what was searched for
  }

  private copied(): void {
    const text = JSON.stringify(changedValues(), null, 2)
    const say = (what: string) => { this.copy.textContent = what; setTimeout(() => { this.copy.textContent = 'Copy changes' }, 1500) }
    // not available on a plain http page from another computer
    if (!navigator.clipboard) { say('No clipboard here'); return }
    navigator.clipboard.writeText(text).then(() => say('Copied'), () => say('Could not copy'))
  }

  private release(): void {
    const at = document.activeElement
    if (at instanceof HTMLElement && this.root.contains(at) && (!this.open || !isTyping(at))) at.blur()
    if (!isTyping(document.activeElement)) this.released()
  }
}
