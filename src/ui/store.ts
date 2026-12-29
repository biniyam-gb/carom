// What is kept in the browser: the player's settings, the tuning from the debug menu, and how that menu was left.
import { DEFAULTS, SIDES, settings, type Settings } from '../settings.ts'
import { applyValues, changedValues } from '../tuning.ts'
import { readBindings } from '../input/bindings.ts'

const VERSION = 1
// The versions being compared mean different things by the same keys and sliders, so each keeps its own.
const SETTINGS = SIDES ? 'carom.settings.fixed2' : 'carom.settings', TUNING = SIDES ? 'carom.tuning.fixed2' : 'carom.tuning.2', PANEL = 'carom.debug'
// Settings that are not simply on, off or 0..1.
const RANGES: Record<string, [number, number]> = { speed: [0.5, 1], resolution: [0.5, 1] }
const WORDS: Record<string, string[]> = { preview: ['always', 'slow', 'off'] satisfies Settings['preview'][], level: ['gentle', 'normal', 'hard'] satisfies Settings['level'][] }

/** False when this browser does not let the page keep anything. */
export let canSave = true

const get = (key: string): string | null => { try { return localStorage.getItem(key) } catch { canSave = false; return null } }
const put = (key: string, value: string): void => { try { localStorage.setItem(key, value) } catch { canSave = false } }
const parse = (raw: string): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null
  } catch { return null }
}

/** Takes from `raw` whatever fits the shape of `base` and leaves the rest as it is. */
function merge(base: Record<string, unknown>, raw: Record<string, unknown>): void {
  for (const k in base) {
    const was = base[k], v = raw[k]
    if (k === 'bindings') base[k] = readBindings(v)
    else if (typeof was === 'number') {
      const [min, max] = RANGES[k] ?? [0, 1]
      if (typeof v === 'number' && Number.isFinite(v)) base[k] = Math.min(max, Math.max(min, v))
    } else if (typeof was === 'boolean') { if (typeof v === 'boolean') base[k] = v }
    else if (typeof was === 'string') { if (typeof v === 'string' && WORDS[k]?.includes(v)) base[k] = v }
    else if (was && typeof was === 'object' && v && typeof v === 'object') merge(was as Record<string, unknown>, v as Record<string, unknown>)
  }
}

function read(key: string): Record<string, unknown> | null {
  const rec = parse(get(key) ?? '')
  return rec && rec.settings && typeof rec.settings === 'object' ? rec.settings as Record<string, unknown> : null
}

let loaded = false
/** Puts everything saved in place. Call it once all tuning groups exist. Later calls do nothing. */
export function loadSaved(): void {
  if (loaded) return
  loaded = true
  const raw = get(SETTINGS)
  let rec = read(SETTINGS)
  if (rec) put(`${SETTINGS}.backup`, raw!)
  else if (raw !== null) {
    // Broken: keep it for whoever wants to know why, and go back to the last one that worked.
    put(`${SETTINGS}.broken`, raw)
    rec = read(`${SETTINGS}.backup`)
  }
  const next = structuredClone(DEFAULTS)
  if (rec) merge(next as unknown as Record<string, unknown>, rec)
  Object.assign(settings, next)

  const values = parse(get(TUNING) ?? '')?.values
  if (values && typeof values === 'object') applyValues(values as Record<string, unknown>)
}

export const saveSettings = (): void => put(SETTINGS, JSON.stringify({ v: VERSION, settings }))
export const saveTuning = (): void => put(TUNING, JSON.stringify({ v: VERSION, values: changedValues() }))

/** Which groups of the debug menu are open. */
export function loadPanel(): Record<string, boolean> {
  const open = parse(get(PANEL) ?? '')?.open, out: Record<string, boolean> = {}
  if (open && typeof open === 'object') for (const [k, v] of Object.entries(open)) if (typeof v === 'boolean') out[k] = v
  return out
}
export const savePanel = (open: Record<string, boolean>): void => put(PANEL, JSON.stringify({ v: VERSION, open }))

/** Runs `job` a moment after the last call, so dragging a slider does not write to disk on every pixel. Also when the page closes. */
export function later(job: () => void, ms = 300): () => void {
  let timer = 0
  const run = () => { if (timer) { clearTimeout(timer); timer = 0; job() } }
  addEventListener('pagehide', run)
  document.addEventListener('visibilitychange', run)
  return () => { clearTimeout(timer); timer = window.setTimeout(run, ms) }
}
