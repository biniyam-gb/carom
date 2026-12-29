// The shape of the simulation. Units are world pixels and seconds; y points down.
// The simulation runs at a fixed 120 steps a second, knows nothing about drawing or sound,
// and reports everything that happened as events.

export const DT = 1 / 120
/** The camera shows this many world pixels from top to bottom at zoom 1. */
export const VIEW_H = 900

export type BallId = 0 | 1
export const INK: BallId = 0 // the blackish ball, left hand
export const CHALK: BallId = 1 // the white ball, right hand
export const other = (b: BallId): BallId => (b === 0 ? 1 : 0)

/** free: rolling or falling. seek: flying at its partner after a strike press. hot: just launched, a projectile. */
export type BallMode = 'free' | 'seek' | 'hot'

export interface Ball {
  id: BallId
  x: number; y: number
  px: number; py: number // position one step ago, for smooth drawing
  vx: number; vy: number
  r: number
  angle: number; pangle: number; spin: number // rolling, radians and radians a second
  mode: BallMode
  modeT: number // seconds in this mode
  parryT: number // seconds left in which a touched attack is parried, 0 = none
  grounded: boolean
  gnx: number; gny: number // ground normal
  airT: number // seconds since it last stood on something
  restT: number // seconds it has been standing nearly still
  jumped: boolean // the last time it left the ground was by a jump
  jumpBuf: number; strikeBuf: number // seconds an early press is still remembered
  charges: number // strikes left
  recharge: number // 0..1 towards the next charge, where the active rule uses time
  /** Where the strike started. path: points round an obstacle, at: the next one. ghost: sealed off, so it passes through walls. */
  seek: { sx: number; sy: number; ghost: boolean; slid: number; path: number[] | null; at: number; length: number; drive: boolean }
  chain: number // enemies hit since it was last launched
  walls: number // wall bounces since it was last launched
  power: number // 0..1, how strong the last launch was
  hp: number; maxHp: number
  inv: number // seconds of mercy after being hurt
  down: boolean // out of health: cannot act, but can still be struck and launched
  wake: number // 0..1, how close a downed ball is to getting up again
  safeX: number; safeY: number // last solid ground, for falling into a pit
  guard: number // seconds of quiet protection right after striking
  // what the special moves need to know (see moves.ts)
  touched: boolean // met any terrain since it was last launched
  floorT: number; wallT: number; wallX: number // seconds since a launched ball touched a floor or wall, and which way the wall faces
  jumpT: number // seconds since it jumped
  skips: number // in a row
  slam: boolean // stomped: the next floor it meets shakes
  pierce: boolean // driven: goes through enemies
  climb: number // running up a wall: the sideways speed it takes over the top, 0 = not climbing
  from: { x: number; y: number } // where its last launch began
}

export type EnemyKind = 'dummy' | 'spitter' | 'ram' | 'shell' | 'wisp'
export type EnemyAct = 'idle' | 'move' | 'windup' | 'attack' | 'recover' | 'stagger' | 'spawn' | 'dead'

export interface Enemy {
  id: number
  kind: EnemyKind
  x: number; y: number; px: number; py: number
  vx: number; vy: number
  r: number // every enemy is a circle for collisions, whatever it looks like
  face: 1 | -1
  hp: number; maxHp: number
  act: EnemyAct
  actT: number // seconds into the act
  actDur: number // how long the act lasts, so actT / actDur is the progress of a telegraph
  aimX: number; aimY: number // where its attack is going
  armor: number // 0 = open everywhere; otherwise see the enemy module
  grounded: boolean
  airT: number // seconds off the ground, for juggles
  hitT: number // seconds since it was last hit (large = long ago)
  hitDx: number; hitDy: number // direction of that hit
  hitBy: [number, number] // seconds until each ball may hit it again
  token: boolean // holds permission to attack
  homeX: number; homeY: number
  ai: Record<string, number> // private numbers of the enemy module
}

export interface Shot {
  id: number
  x: number; y: number; px: number; py: number
  vx: number; vy: number
  r: number
  from: number // enemy id
  side: 'enemy' | 'player' // player: it was parried and now hurts enemies
  life: number
  dmg: number // against enemies, once parried
}

/** solid: blocks everything. ledge: only from above. hazard: hurts balls and kills enemies. gate: solid while a fight has it shut. crate: solid until broken. */
export type SolidKind = 'solid' | 'ledge' | 'hazard' | 'gate' | 'crate'

export interface Solid {
  id: number
  kind: SolidKind
  pts: number[] // convex polygon, x0,y0,x1,y1..., clockwise on screen
  x0: number; y0: number; x1: number; y1: number // bounds
  on: boolean // false: not there (open gate, broken crate)
  hp: number // crates
}

export interface Bell { x: number; y: number; r: number; t: number } // t: seconds since it was rung
export interface Checkpoint { x: number; y: number; lit: boolean }
/** A prompt that shows while a ball is inside. {inkJump} and friends become the bound key or button. */
export interface Sign { x: number; y: number; w: number; h: number; text: string; seen: number }

export interface Fight {
  on: boolean
  wave: number // 1-based
  waves: number
  left: number // enemies still to beat in this wave
  restT: number // seconds of the pause between waves still to go
  intensity: number // 0..1, for the music; also moves outside of set fights
}

export const RANKS = ['', 'D', 'C', 'B', 'A', 'S', 'CAROM'] as const

export interface Order { jump: boolean; strike: boolean }
export type MoveName = 'stomp' | 'shock' | 'skip' | 'kick' | 'drive' | 'twin' | 'whirl' | 'release'

export interface World {
  t: number
  tick: number
  rand: () => number // seeded, 0..1. The simulation never uses Math.random
  balls: [Ball, Ball]
  enemies: Enemy[]
  shots: Shot[]
  solids: Solid[]
  bells: Bell[]
  checkpoints: Checkpoint[]
  signs: Sign[]
  events: SimEvent[] // filled by steps, emptied by the game loop once a frame
  freeze: number // seconds of hitstop left; nothing moves meanwhile
  slow: { scale: number; t: number } // slow motion and how many real seconds are left of it
  rally: { count: number; best: number; last: BallId | -1; t: number; dry: number } // t: seconds before it is lost. dry: launches since either ball touched anything else
  style: { points: number; rank: number; recent: string[] } // rank indexes RANKS; points 0..1 towards the next rank
  fight: Fight
  bounds: { x0: number; y0: number; x1: number; y1: number } // the camera stays inside; below y1 is a fall
  spawn: { x: number; y: number }
  over: { t: number; cause: string } | null // both balls down; a retry follows by itself
  assist: { invincible: boolean; aim: boolean; slowTelegraphs: boolean; level: 'gentle' | 'normal' | 'hard' }
  /** Other rules for moving the two balls, when a different version is being tried. */
  rule: ((w: World) => void) | null
  /** Time stands still on purpose, and the balls take orders that happen when it goes on. */
  held: { on: boolean; orders: [Order, Order] }
  /** The two are spinning round each other. x, y is the middle, size the distance of each ball from it. */
  whirl: { t: number; x: number; y: number; vx: number; vy: number; r: number; angle: number; dir: number; size: number } | null
  nextId: number
  /** The launch being shown in the current hitstop, so a slightly late second strike still makes a clash. */
  fresh: { by: BallId; t: number; sx: number; sy: number } | null
}

/** x, y is always where it happened. dx, dy is a unit direction. speed is in world pixels a second. */
export type SimEvent =
  | { type: 'jump'; ball: BallId; x: number; y: number }
  | { type: 'land'; ball: BallId; x: number; y: number; speed: number }
  | { type: 'seek'; ball: BallId; x: number; y: number; tx: number; ty: number; ghost: boolean }
  /** ball was launched by its partner. power 0..1. */
  | { type: 'launch'; ball: BallId; x: number; y: number; dx: number; dy: number; speed: number; power: number; rally: number }
  /** both balls struck at the same moment and met. */
  | { type: 'clash'; x: number; y: number; dx: number; dy: number; hits: number }
  /** nx, ny points away from the wall. */
  | { type: 'bounce'; ball: BallId; x: number; y: number; nx: number; ny: number; speed: number; hot: boolean }
  /** a strike ran into terrain and was lost. */
  | { type: 'blocked'; ball: BallId; x: number; y: number }
  /** pressed, but there is no strike or no ground to use. */
  | { type: 'denied'; ball: BallId; what: 'jump' | 'strike' }
  | { type: 'recharge'; ball: BallId }
  /** size 0..1 is the weight of the hit. by is the ball, or -1 for a returned shot or a hazard. */
  | { type: 'hit'; enemy: number; kind: EnemyKind; by: BallId | -1; x: number; y: number; dx: number; dy: number; dmg: number; size: number; weak: boolean; chain: number; clash: boolean }
  | { type: 'armor'; enemy: number; kind: EnemyKind; x: number; y: number; dx: number; dy: number }
  /** overkill 0..1. last: nothing is left of the fight. how: ball, shot, spikes or pit. */
  | { type: 'kill'; enemy: number; kind: EnemyKind; x: number; y: number; dx: number; dy: number; overkill: number; last: boolean; how: 'ball' | 'shot' | 'hazard' | 'pit' }
  | { type: 'stagger'; enemy: number; kind: EnemyKind; x: number; y: number }
  /** an attack has begun to show itself; it lands after dur seconds. */
  | { type: 'windup'; enemy: number; kind: EnemyKind; x: number; y: number; dur: number }
  | { type: 'attack'; enemy: number; kind: EnemyKind; x: number; y: number; dx: number; dy: number }
  | { type: 'dodge'; enemy: number; kind: EnemyKind; x: number; y: number; dx: number; dy: number }
  | { type: 'spawn'; enemy: number; kind: EnemyKind; x: number; y: number }
  | { type: 'shotGone'; x: number; y: number; dx: number; dy: number; side: 'enemy' | 'player' }
  /** perfect: inside the parry window. Otherwise a hot ball merely knocked the attack away. */
  | { type: 'parry'; ball: BallId; what: 'shot' | 'body'; perfect: boolean; x: number; y: number; dx: number; dy: number }
  | { type: 'hurt'; ball: BallId; x: number; y: number; dx: number; dy: number; hp: number; cause: string }
  | { type: 'heal'; ball: BallId; x: number; y: number; hp: number }
  | { type: 'down'; ball: BallId; x: number; y: number; cause: string }
  | { type: 'wake'; ball: BallId; x: number; y: number }
  | { type: 'fall'; ball: BallId; x: number; y: number }
  | { type: 'respawn'; ball: BallId; x: number; y: number }
  | { type: 'over'; cause: string }
  | { type: 'retry' }
  | { type: 'crate'; x: number; y: number; dx: number; dy: number }
  | { type: 'bell'; x: number; y: number; dx: number; dy: number }
  | { type: 'checkpoint'; x: number; y: number }
  | { type: 'fightStart'; waves: number }
  | { type: 'wave'; n: number; of: number }
  | { type: 'fightEnd' }
  | { type: 'rank'; rank: number; up: boolean }
  | { type: 'rally'; count: number } // it grew
  | { type: 'rallyEnd'; count: number }
  /** a special move (see moves.ts). ball -1: both. n: how many in a row, or for a shock how many it hit. */
  | { type: 'move'; name: MoveName; ball: BallId | -1; x: number; y: number; dx: number; dy: number; n: number }
  | { type: 'hold'; on: boolean } // time was stopped or let go
  | { type: 'order'; ball: BallId; what: 'jump' | 'strike'; on: boolean } // given or taken back while time stands still

/** A button press. There is no "held": one click, one effect. */
export type Press = 'inkJump' | 'inkStrike' | 'chalkJump' | 'chalkStrike' | 'freeze'
