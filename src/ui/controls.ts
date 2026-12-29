// One control for each kind of thing, used by the menus and the debug panel alike.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  reset: 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4.5h4.5',
  fold: 'M9 6l6 6-6 6',
  tune: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
}
export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('class', 'icon')
  s.setAttribute('aria-hidden', 'true')
  p.setAttribute('d', PATHS[name])
  s.append(p)
  return s
}

export function button(label: string, run: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', `btn ${cls}`, label)
  b.type = 'button'
  b.addEventListener('click', run)
  return b
}

/** A button with only a picture; the label is for the tooltip and screen readers. */
export function iconButton(name: keyof typeof PATHS, label: string, run: () => void, cls = ''): HTMLButtonElement {
  const b = button('', run, `round ${cls}`)
  b.append(icon(name))
  b.title = label
  b.setAttribute('aria-label', label)
  return b
}

/** For what cannot be undone: the first click asks, the second does it. Looking away takes the question back. */
export function sureButton(label: string, ask: () => string, run: () => void, cls = ''): HTMLButtonElement {
  let sure = false
  const calm = () => { if (sure) { sure = false; b.textContent = label; b.classList.remove('sure') } }
  const b = button(label, () => {
    if (sure) { calm(); run(); return }
    sure = true
    b.textContent = ask()
    b.classList.add('sure')
  }, cls)
  // only when another control was chosen: the debug panel gives the focus back to the game after every click
  b.addEventListener('blur', (e) => { if (e.relatedTarget) calm() })
  b.addEventListener('pointerleave', calm)
  return b
}

export interface Control {
  row: HTMLElement // label and control together
  item: HTMLElement // what takes the focus
  refresh(): void // show the current value, if it changed
}

// How left and right change a focused control. Kept here so the menu needs no idea of what it is moving.
const adjusters = new WeakMap<Element, (dir: -1 | 1) => void>()
export function adjust(item: Element, dir: -1 | 1): boolean {
  const f = adjusters.get(item)
  f?.(dir)
  return !!f
}

let ids = 0
function rowOf(label: string, tip: string, cls: string, item: HTMLElement, ...rest: Node[]): HTMLElement {
  const l = el('label', '', label)
  if (tip) l.title = tip
  item.id = `c${++ids}`
  l.id = `${item.id}l`
  l.htmlFor = item.id
  item.setAttribute('aria-labelledby', l.id)
  return el('div', `row ${cls}`, l, item, ...rest)
}

export interface SliderSpec {
  label: string; tip?: string
  min: number; max: number; step: number
  get(): number
  set(v: number): void
  show(v: number): string
  done?(): void // let go: a good moment to let it be heard or felt
  typed?: boolean // the number can be typed as well
}

export function slider(s: SliderSpec): Control {
  const range = el('input', 'slider')
  range.type = 'range'
  range.min = String(s.min)
  range.max = String(s.max)
  range.step = String(s.step)
  const value = s.typed ? el('input', 'value') : el('span', 'value')
  let shown = NaN
  const write = (text: string) => { if (value instanceof HTMLInputElement) value.value = text; else value.textContent = text }
  const refresh = () => {
    const v = s.get()
    if (v === shown || document.activeElement === value) return
    shown = v
    range.value = String(v)
    range.style.setProperty('--p', String((Math.min(s.max, Math.max(s.min, v)) - s.min) / (s.max - s.min)))
    range.setAttribute('aria-valuetext', s.show(v))
    write(s.show(v))
  }
  const put = (v: number) => { s.set(v); refresh() }
  range.addEventListener('input', () => put(+range.value))
  range.addEventListener('change', () => s.done?.())
  adjusters.set(range, (dir) => {
    // whole steps from the lowest value, and no 0.30000000000000004
    const n = Math.round((s.get() - s.min) / s.step) + dir
    put(+Math.min(s.max, Math.max(s.min, s.min + n * s.step)).toFixed(6))
    s.done?.()
  })
  if (value instanceof HTMLInputElement) {
    value.type = 'text'
    value.inputMode = 'decimal'
    value.spellcheck = false
    value.autocomplete = 'off'
    value.setAttribute('aria-label', s.label)
    const finish = (keep: boolean) => {
      const v = parseFloat(value.value.replace(',', '.'))
      // untouched text must not round the real number to what was shown
      const typed = keep && Number.isFinite(v) && value.value !== s.show(s.get())
      shown = NaN
      value.blur()
      if (typed) s.set(Math.min(s.max, Math.max(s.min, v)))
      refresh()
    }
    // Firefox puts the caret where the click lands after the focus, so the first click selects once more
    let fresh = false
    value.addEventListener('focus', () => { fresh = true; value.select() })
    value.addEventListener('click', () => { if (fresh) value.select(); fresh = false })
    value.addEventListener('blur', () => { if (!Number.isNaN(shown)) finish(true) })
    value.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(e.key === 'Enter') } })
  }
  refresh()
  return { row: rowOf(s.label, s.tip ?? '', 'has-slider', range, value), item: range, refresh }
}

export function toggle(s: { label: string; tip?: string; get(): boolean; set(v: boolean): void }): Control {
  const b = el('button', 'switch', el('i'))
  b.type = 'button'
  b.setAttribute('role', 'switch')
  let shown: boolean | null = null
  const refresh = () => {
    const v = s.get()
    if (v === shown) return
    shown = v
    b.setAttribute('aria-checked', String(v))
  }
  const put = (v: boolean) => { if (v !== s.get()) s.set(v); refresh() }
  b.addEventListener('click', () => put(!s.get()))
  adjusters.set(b, (dir) => put(dir > 0))
  refresh()
  return { row: rowOf(s.label, s.tip ?? '', 'has-switch', b), item: b, refresh }
}

export function choice<K extends string>(s: { label: string; tip?: string; options: Record<K, string>; get(): K; set(v: K): void }): Control {
  const keys = Object.keys(s.options) as K[], box = el('div', 'choice'), parts = new Map<K, HTMLButtonElement>()
  box.setAttribute('role', 'radiogroup')
  box.tabIndex = 0
  let shown: K | null = null
  const refresh = () => {
    const v = s.get()
    if (v === shown) return
    shown = v
    for (const [k, b] of parts) b.setAttribute('aria-checked', String(k === v))
  }
  const put = (v: K) => { if (v !== s.get()) s.set(v); refresh() }
  for (const k of keys) {
    const b = el('button', '', s.options[k])
    b.type = 'button'
    b.tabIndex = -1 // the group is one stop; left and right move inside it
    b.setAttribute('role', 'radio')
    b.addEventListener('click', () => { box.focus({ preventScroll: true }); put(k) })
    parts.set(k, b)
    box.append(b)
  }
  adjusters.set(box, (dir) => put(keys[Math.min(keys.length - 1, Math.max(0, keys.indexOf(s.get()) + dir))]!))
  refresh()
  return { row: rowOf(s.label, s.tip ?? '', 'has-choice', box), item: box, refresh }
}

export const percent = (v: number): string => `${Math.round(v * 100)}%`
/** For amounts where nothing at all is a choice of its own. */
export const amount = (v: number): string => v <= 0 ? 'Off' : percent(v)
