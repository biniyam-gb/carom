// Rules for which key does what. No DOM here, so it can be checked in Node.
import { ACTIONS, DEFAULTS, type Action, type Settings } from '../settings.ts'

type Bindings = Settings['bindings']

export const isPad = (code: string): boolean => code.startsWith('Pad')

/** Escape always pauses. It also cancels a rebind, so it could never be put back if it were lost. */
export const FIXED = 'Escape'

/** Keys the browser or the system keeps for itself, or that this game needs elsewhere. Ctrl with W closes the tab, and nothing can prevent it. */
const TAKEN = /^(Escape|Backquote|Control.*|Alt.*|Meta.*|OS.*|ContextMenu|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|F5|F11|F12|Fn.*|Audio.*|Media.*|Browser.*|Launch.*)$/
export const usable = (code: string): boolean => isPad(code) ? /^Pad([0-9]|1[0-5])$/.test(code) : /^[A-Z][A-Za-z0-9]+$/.test(code) && !TAKEN.test(code)

export interface Rebound {
  from: Action | null // the action that had the code before
  got: string | null // what that action has in its place now
}

/** Puts `code` where `old` was (null: an empty place). If another action had it, the two swap; with nothing to swap it is simply taken away. */
export function rebind(b: Bindings, action: Action, old: string | null, code: string): Rebound {
  const list = b[action], at = old === null ? -1 : list.indexOf(old)
  if (old === code) return { from: null, got: null }
  const from = ACTIONS.find((a) => b[a].includes(code)) ?? null
  if (from) {
    const theirs = b[from], i = theirs.indexOf(code)
    if (at >= 0) theirs[i] = old!
    else theirs.splice(i, 1)
  }
  if (at >= 0) list[at] = code
  else list.push(code)
  return { from: from === action ? null : from, got: from && at >= 0 ? old : null }
}

/** Saved bindings, checked. */
export function readBindings(raw: unknown): Bindings {
  const saved = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = {} as Bindings, seen = new Set<string>()
  for (const a of ACTIONS) {
    const list = Array.isArray(saved[a]) ? saved[a] as unknown[] : []
    out[a] = a === 'pause' ? [FIXED] : []
    let keys = 0, pads = 0
    for (const code of list) {
      // a code on two actions would make one of them dead, so the first keeps it
      if (typeof code !== 'string' || !usable(code) || seen.has(code)) continue
      if (isPad(code) ? pads++ >= 1 : keys++ >= keySlots(a)) continue
      seen.add(code)
      out[a].push(code)
    }
  }
  // an action nobody can perform gets back whichever of its usual keys are still free
  for (const a of ACTIONS) {
    if (out[a].some((c) => c !== FIXED)) continue
    for (const code of DEFAULTS.bindings[a]) if (code !== FIXED && !seen.has(code)) { seen.add(code); out[a].push(code) }
  }
  return out
}

/** How many keyboard places the controls page shows for an action. Pause has Escape besides its one. */
export const keySlots = (a: Action): number => a === 'pause' ? 1 : 2
