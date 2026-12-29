// Every sound the game can make: how loud it sits in the mix and how many copies may ring at once.
// All files are normalised to about the same loudness, so level alone decides the balance.

export interface Sound {
  level: number // 1 is the loudest thing in the game
  same: number // copies at once before the oldest gives way
  /** played instead while this one has no file */
  or?: SoundName
  /** how much of the random pitch variation it gets; musical sounds get none */
  vary?: number
}

const s = (level: number, same = 3, or?: string, vary = 1): Sound => ({ level, same, or: or as SoundName, vary })

export const SOUNDS = {
  // the balls
  jump: s(0.42, 2),
  land: s(0.34, 3),
  land_hard: s(0.55, 2, 'land'),
  strike: s(0.4, 2),
  stroke_ink: s(0.22, 1), // the balls draw: a brush under Ink's strike
  stroke_chalk: s(0.22, 1), // and a chalk under Chalk's
  launch: s(0.85, 3),
  launch_low: s(0.72, 2),
  launch_hot: s(0.62, 2),
  clash: s(1, 1, 'launch_hot'),
  bounce: s(0.55, 4),
  bounce_hot: s(0.5, 3, 'bounce'),
  blocked: s(0.5, 2, 'bounce'),
  denied: s(0.22, 1),
  recharge: s(0.13, 2, undefined, 0.3),
  hurt: s(0.8, 2),
  down: s(0.7, 2),
  wake: s(0.5, 2, 'heal'),
  heal: s(0.42, 2, undefined, 0),
  fall: s(0.5, 2, 'strike'),
  respawn: s(0.4, 2, 'jump'),
  // hits on enemies
  hit: s(0.62, 4),
  hit_big: s(0.8, 3, 'hit'),
  hit_spot: s(0.55, 2), // on top of a hit: the weak spot
  hit_wood: s(0.5, 3), // on top of a hit: the wooden dummy
  armor: s(0.6, 3),
  stagger: s(0.5, 2),
  kill: s(0.7, 3, 'hit_big'),
  kill_big: s(0.85, 2, 'kill'),
  last_kill: s(0.8, 1, undefined, 0),
  parry_perfect: s(0.9, 2, 'deflect', 0.2),
  deflect: s(0.5, 2, 'armor'),
  tear: s(0.45, 3), // a beaten drawing tears
  // special moves
  stomp: s(0.75, 1, 'launch_hot'),
  shock: s(0.9, 1, 'land_hard'),
  skip: s(0.5, 2, 'bounce'),
  kick: s(0.6, 2, 'bounce_hot'),
  drive: s(0.75, 1, 'launch_hot'),
  twin: s(0.65, 1, 'jump'),
  release: s(0.85, 1, 'launch_hot'),
  // time standing still
  hold_on: s(0.6, 1, undefined, 0),
  hold_off: s(0.55, 1, undefined, 0),
  order: s(0.4, 3, undefined, 0.6),
  order_off: s(0.25, 3, 'order', 0.6),
  // enemies
  warn_spitter: s(0.55, 2),
  warn_ram: s(0.62, 2),
  warn_shell: s(0.55, 2),
  warn_wisp: s(0.55, 2),
  spit: s(0.55, 3),
  charge: s(0.55, 2),
  slam: s(0.75, 2),
  swoop: s(0.5, 2, 'strike'),
  dodge: s(0.35, 2, 'strike'),
  spawn: s(0.35, 3),
  shot_gone: s(0.3, 3),
  // the room
  crate: s(0.65, 2),
  bell: s(0.6, 2, undefined, 0),
  checkpoint: s(0.5, 1, 'bell', 0),
  fight_start: s(0.7, 1, undefined, 0),
  wave: s(0.5, 1, undefined, 0),
  fight_end: s(0.65, 1, undefined, 0),
  rank_up: s(0.4, 1, undefined, 0),
  rank_down: s(0.25, 1, undefined, 0),
  note: s(0.42, 3, undefined, 0),
  rally_end: s(0.25, 1, undefined, 0.4),
  over: s(0.6, 1, 'down'),
  // held for as long as something lasts
  roll_loop: s(0.4, 2),
  gallop_loop: s(0.6, 1),
  fizz_loop: s(0.3, 1),
  whirl_loop: s(0.7, 1),
  heart_loop: s(0.55, 1),
  room_loop: s(0.5, 1),
  // menus
  ui_move: s(0.22, 2, undefined, 0.5),
  ui_pick: s(0.35, 2, 'ui_move', 0.5),
  ui_back: s(0.3, 2, 'ui_move', 0.5),
  ui_open: s(0.35, 1, 'ui_pick', 0.3),
  ui_close: s(0.3, 1, 'ui_back', 0.3),
} satisfies Record<string, Sound>

export type SoundName = keyof typeof SOUNDS
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[]
export const sound = (n: SoundName): Sound => SOUNDS[n]
