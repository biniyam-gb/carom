// What a player can set in the menus. Saved by the ui module.

export type Action = 'inkJump' | 'inkStrike' | 'chalkJump' | 'chalkStrike' | 'freeze' | 'pause' | 'retry'
export const ACTIONS: Action[] = ['inkJump', 'inkStrike', 'chalkJump', 'chalkStrike', 'freeze', 'pause', 'retry']

export interface Settings {
  bindings: Record<Action, string[]> // KeyboardEvent.code, or Pad0..Pad15 for controller buttons
  volume: { all: number; effects: number; music: number; ambience: number } // 0..1
  shake: number // 0..1
  flash: number // 0..1, also scales the impact frame
  slowMotion: boolean // hitstop and slow motion
  rumble: number // 0..1
  preview: 'always' | 'slow' | 'off' // the aiming line: always, only while time is slow or the ball rests, never
  prompts: boolean
  numbers: boolean // damage numbers
  highContrast: boolean // thicker outlines, plainer background
  level: 'gentle' | 'normal' | 'hard'
  speed: number // game speed 0.5..1
  invincible: boolean
  aim: boolean // a launch that nearly lines up with an enemy snaps to it
  slowTelegraphs: boolean // attacks give half again as much warning
  resolution: number // 0.5..1 of the screen's own resolution
  showFps: boolean
}

export const DEFAULTS: Settings = {
  bindings: {
    inkJump: ['KeyD', 'KeyW', 'Pad4'], inkStrike: ['KeyF', 'KeyS', 'Pad6'],
    chalkJump: ['KeyK', 'ArrowUp', 'Pad5'], chalkStrike: ['KeyJ', 'ArrowDown', 'Pad7'],
    freeze: ['Space', 'Pad0'],
    pause: ['Escape', 'KeyP', 'Pad9'], retry: ['KeyR', 'Pad8'],
  },
  volume: { all: 0.8, effects: 1, music: 0.6, ambience: 0.6 },
  shake: 1, flash: 1, slowMotion: true, rumble: 1, preview: 'always', prompts: true, numbers: true, highContrast: false,
  level: 'normal', speed: 1, invincible: false, aim: true, slowTelegraphs: false, resolution: 1, showFps: false,
}

/** The version in which Ink always strikes to the right and Chalk to the left. Each ball's jump key is its high shot. */
export const SIDES = !!import.meta.env.VITE_SIDES
if (SIDES) { DEFAULTS.preview = 'off'; Object.assign(DEFAULTS.bindings, { inkJump: ['KeyD', 'Pad4'], inkStrike: ['KeyF', 'Pad6'], chalkJump: ['KeyK', 'Pad5'], chalkStrike: ['KeyJ', 'Pad7'] }) }

/** The one live copy. Change its fields in place, then call the ui module's save. */
export const settings: Settings = structuredClone(DEFAULTS)
