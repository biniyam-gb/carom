// Readable names for keys and controller buttons.

/** Which words are printed on the controller. Buttons are counted by position, so only the names differ. */
export type PadBrand = 'xbox' | 'playstation' | 'nintendo' | 'other'

const PADS: Record<PadBrand, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'LS', 'RS', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
  // unknown make: the names most games use
  other: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
}

/** Chrome gives "... (STANDARD GAMEPAD Vendor: 045e Product: 02fd)", Firefox gives "045e-02fd-Name". */
export function padBrand(id: string): PadBrand {
  if (/054c|playstation|dualshock|dualsense/i.test(id)) return 'playstation'
  if (/057e|nintendo|joy-con|switch pro/i.test(id)) return 'nintendo'
  if (/045e|xbox|xinput/i.test(id)) return 'xbox'
  return 'other'
}

const KEYS: Record<string, string> = {
  Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  MetaLeft: 'The system key', MetaRight: 'The system key', ContextMenu: 'The menu key',
  PageUp: 'Pg Up', PageDown: 'Pg Dn', Insert: 'Ins', Delete: 'Del', CapsLock: 'Caps Lock',
  NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
  // what is printed there on a US keyboard, until the browser tells us the real layout
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '<',
}

// Keys are stored by position, but people read what is printed on them: the key at KeyW is a Z on a French keyboard.
// Chrome can tell the whole layout at once. Firefox cannot, so there each key's name is learned when it is first pressed.
const printed = new Map<string, string>()
/** Letters outside this range (Amharic, Greek...) are rarely the only print on a key, so the Latin name is kept for them. */
const PLAIN = /^[!-~\u00a1-\u024f]$/

function remember(code: string, key: string): boolean {
  if (!/^(Key|Digit|Comma|Period|Slash|Semicolon|Quote|Bracket|Backslash|Minus|Equal|IntlBackslash)/.test(code) || !PLAIN.test(key)) return false
  // some letters grow into two when capitalised
  const up = key.toUpperCase(), name = up.length === 1 ? up : key
  if (printed.get(code) === name) return false
  printed.set(code, name)
  return true
}

/** Calls back once the layout is known, if this browser can tell it. */
export function readLayout(done: () => void): void {
  const kb = (navigator as { keyboard?: { getLayoutMap?(): Promise<Iterable<[string, string]>> } }).keyboard
  kb?.getLayoutMap?.().then((map) => {
    for (const [code, key] of map) remember(code, key)
    done()
  }).catch(() => { /* not allowed here: names are learned from presses instead */ })
}

/** True if this press taught us a new name. */
export function learnKey(e: KeyboardEvent): boolean {
  // with a modifier down the key prints something else
  if (e.ctrlKey || e.altKey || e.metaKey || (e.shiftKey && !e.code.startsWith('Key'))) return false
  return remember(e.code, e.key)
}

export function codeName(code: string, brand: PadBrand = 'other'): string {
  if (code.startsWith('Pad')) return PADS[brand][+code.slice(3)] ?? code
  return printed.get(code) ?? KEYS[code]
    ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2')
}
