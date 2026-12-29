// The game loop: fixed steps of 1/120 s for the simulation, drawing as often as the screen allows,
// and every event passed on to whoever makes it seen, heard or felt.

import { Audio } from './audio/audio.ts'
import { Cam, Camera } from './fx/camera.ts'
import { Effects } from './fx/effects.ts'
import { Hud } from './fx/hud.ts'
import { Quiet } from './fx/quiet.ts'
import { createPainter } from './gfx/painter.ts'
import { Scene } from './gfx/scene.ts'
import { Input } from './input/input.ts'
import { settings, type Action } from './settings.ts'
import { Move } from './sim/balls.ts'
import { hurt, reach } from './sim/combat.ts'
import { spawnEnemy } from './sim/enemies.ts'
import { startFight } from './sim/fight.ts'
import { testRoom } from './sim/room.ts'
import { well } from './level/well.ts'
import { DT, type EnemyKind, type SimEvent, type World } from './sim/types.ts'
import { createWorld, step } from './sim/world.ts'
import { choice, define, flag, groups, num } from './tuning.ts'
import { Ui } from './ui/ui.ts'

const Testing = define('Testing', {
  pace: choice('calm', { calm: 'Calm', before: 'As before' }, 'Pace', 'Calm: everything runs a little slower, so there is time to look and decide'),
  time: num(1, 0.05, 2, 0.05, 'Time', 'Slows down or speeds up everything'),
  circles: flag(false, 'Show hit circles', 'Red: where an enemy can be hit. Blue: how close an attack must come to a ball'),
})

// What is being compared in the test room comes first in the debug menu.
const FIRST = ['Movement', 'Ball hits', 'Rules', 'Testing']
const place = (name: string): number => (FIRST.indexOf(name) + 1 || FIRST.length + 1)
groups.sort((a, b) => place(a.name) - place(b.name))

/** The room for trying things out is at ?room, everything else is the story. */
const QUERY = new URLSearchParams(location.search), STORY = !QUERY.has('room')
const PACE = { calm: 0.86, before: 1 }
// Closer and slower than the room for trying things out: there is more to look at and less to miss.
if (STORY) Object.assign(Cam, { calm: 1.16, fight: 1.02, follow: 0.62, in: 2.2, ahead: 0.2, shake: 15, kick: 0.6, punch: 0.5, lift: 120 })

const canvas = document.getElementById('screen') as HTMLCanvasElement
const painter = createPainter(canvas)
const scene = new Scene(), camera = new Camera(), effects = new Effects(scene), hud = new Hud(), quiet = new Quiet()
quiet.figures = () => scene.figures
const audio = new Audio(), input = new Input()

let world: World
let seed = 1
let owed = 0 // simulated seconds still to be stepped

function start(at?: { x: number; y: number }, fresh = false): void {
  world = createWorld(STORY ? well() : testRoom(), seed++, at, settings.level, fresh)
  owed = 0
  input.clear()
  scene.build(world)
  effects.clear()
  quiet.clear()
  camera.snap(world)
}

function goTo(x: number, y = 0): void {
  start({ x, y: y - 4 })
}

/** Beside the balls, on the side with more room. */
function add(kind: EnemyKind): void {
  const [a, b] = world.balls, x = (a.x + b.x) / 2, right = x + 420 < world.bounds.x1 - 260
  spawnEnemy(world, kind, x + (right ? 420 : -420), Math.min(a.y, b.y) - (kind === 'wisp' ? 260 : 60))
}

const ui = new Ui({
  onPause: () => input.clear(),
  onResume: () => { input.clear(); last = performance.now() },
  onRetry: () => start(world.spawn),
  onSettings: () => resize(),
  sound: (name) => audio.ui(name),
  debug: [
    ...(STORY ? [
      { label: 'Beginning', run: () => start(undefined, true) },
      { label: 'Silt halls', run: () => goTo(1700) },
      { label: 'Stair', run: () => goTo(4260, -130) },
      { label: 'Winder', run: () => goTo(5900, -690) },
      { label: 'Gallery', run: () => goTo(6900, -690) },
      { label: 'Old Wick', run: () => goTo(8900, -690) },
      { label: 'Longshanks', run: () => goTo(9380, -690) },
      { label: 'The bell', run: () => goTo(11400, -690) },
    ] : [
      { label: 'Move', run: () => goTo(300) },
      { label: 'Cross', run: () => goTo(1380) },
      { label: 'Climb', run: () => goTo(3460) },
      { label: 'Bank', run: () => goTo(4300) },
      { label: 'Squeeze', run: () => goTo(5000, -430) },
      { label: 'Parry', run: () => goTo(5880) },
      { label: 'Arena', run: () => goTo(7100) },
      { label: 'Start a fight', run: () => { if (world.balls[0].x < 6660) goTo(7100); startFight(world) } },
      { label: 'Add dummy', run: () => add('dummy') },
      { label: 'Add spitter', run: () => add('spitter') },
      { label: 'Add ram', run: () => add('ram') },
      { label: 'Add shell', run: () => add('shell') },
      { label: 'Add wisp', run: () => add('wisp') },
    ]),
    { label: 'Remove enemies', run: () => { world.enemies.length = world.shots.length = 0 } },
    { label: 'Hurt Ink', run: () => hurt(world, 0, world.balls[0].x, world.balls[0].y, 0, -1, 'the debug menu') },
    { label: 'Hurt Chalk', run: () => hurt(world, 1, world.balls[1].x, world.balls[1].y, 0, -1, 'the debug menu') },
  ],
}, input)

// Two sets of rules side by side, for as long as it is open which one is better. V goes from one to the other.
const KEPT = 'carom.rules', pick = document.createElement('div')
function rules(volley: boolean): void {
  Move.rule = volley ? 'volley' : 'loft'
  localStorage.setItem(KEPT, Move.rule)
  pick.innerHTML = ''
  for (const [name, on] of [['Volleyball', volley], ['Before', !volley]] as const) {
    const b = document.createElement('button')
    b.textContent = name
    b.tabIndex = -1
    b.style.cssText = `font:400 16px "IM Fell English",serif;padding:3px 11px;border:1px solid #ffe9c8;cursor:pointer;background:${on ? '#ffe9c8' : 'transparent'};color:${on ? '#140a14' : '#ffe9c8'}`
    b.onclick = () => { if (!on) rules(!volley); b.blur() }
    pick.append(b)
  }
  const hint = document.createElement('span')
  hint.textContent = 'V'
  hint.style.cssText = 'font:400 15px "IM Fell English",serif;color:#ffe9c8;margin-left:8px;opacity:.75'
  pick.append(hint)
}
pick.style.cssText = 'position:fixed;left:44px;top:10px;z-index:5;display:flex;align-items:center'
document.body.append(pick)
addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !ui.paused && !(e.target instanceof HTMLInputElement)) rules(Move.rule !== 'volley') })

function resize(): void { painter.resize(innerWidth, innerHeight, settings.resolution) }
addEventListener('resize', resize)
for (const kind of ['pointerdown', 'keydown'] as const) addEventListener(kind, () => audio.unlock())

function tell(e: SimEvent): void {
  // Losing a fight costs the wave, not the whole fight.
  if (e.type === 'retry') { const { on, wave } = world.fight; start(world.spawn); if (on) startFight(world, undefined, wave); return }
  scene.event(e, world)
  camera.event(e, world)
  if (STORY) quiet.event(e, world)
  else { effects.event(e, world); hud.event(e, world) }
  audio.event(e, world, camera.view)
  input.event(e)
}

const keyName = (a: Action): string => input.keyName(a)
let last = performance.now(), fps = 60, ms = 0

function frame(now: number): void {
  requestAnimationFrame(frame)
  const began = performance.now()
  // A long pause between frames (a hidden tab, a hiccup) must not be caught up in one jump.
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  input.update(dt)
  if (input.take('pause')) { if (ui.paused) ui.resume(); else ui.pause() }
  if (input.take('retry') && !ui.paused) start(world.spawn)

  if (!ui.paused) {
    const a = world.assist
    a.invincible = settings.invincible
    a.aim = settings.aim
    a.slowTelegraphs = settings.slowTelegraphs
    owed += dt * ui.pace * settings.speed * Testing.time * (STORY ? PACE[Testing.pace] : 1) * (settings.slowMotion && world.slow.t > 0 ? world.slow.scale : 1)
    if (owed > DT * 14) owed = DT * 14
    // Presses are only collected when a step is about to use them, so slow motion cannot lose one.
    let presses = owed >= DT ? input.drain() : null
    while (owed >= DT) {
      if (!settings.slowMotion) world.freeze = 0
      step(world, presses ?? [])
      presses = null
      owed -= DT
    }
    const events = world.events
    world.events = []
    for (const e of events) tell(e)
    scene.update(world, dt)
    camera.update(world, dt, innerWidth / innerHeight)
    if (STORY) quiet.update(world, dt)
    else { effects.update(world, dt); hud.update(world, dt) }
  }
  audio.update(world, camera.view, dt, ui.paused)
  draw()
  ms += (performance.now() - began - ms) * 0.1
  fps += ((dt > 0 ? 1 / dt : 60) - fps) * 0.05
  ui.update({ fps, ms, world })
}

function draw(): void {
  // While time stands still both kept positions belong to different moments; hold the newer one.
  const a = world.freeze > 0 || world.held.on ? 1 : owed / DT, v = camera.view
  painter.begin(v)
  painter.space('world')
  scene.back(painter, world, a, v)
  if (STORY) quiet.under(painter, world, a, v)
  else effects.under(painter, world, a, v)
  scene.actors(painter, world, a, v)
  if (STORY) quiet.over(painter, world, a, v)
  else effects.over(painter, world, a, v)
  scene.front(world, v)
  if (Testing.circles) {
    for (const e of world.enemies) painter.ring(e.x, e.y, e.r, 2, 0xff3b5c)
    for (const b of world.balls) painter.ring(b.x, b.y, reach(b), 2, 0x2f7bff)
  }
  painter.space('screen')
  if (STORY) quiet.draw(painter, world, a, v, keyName)
  else hud.draw(painter, world, a, v, keyName, input.usingPad)
  painter.end()
}

await painter.ready
resize()
// Switching between the two versions keeps the place, so the same spot can be compared.
rules(localStorage.getItem(KEPT) !== 'loft')
start(undefined, true)
document.getElementById('boot')?.remove()
void audio.load()
if (import.meta.env.DEV || QUERY.has('look')) Object.assign(window, { carom: { get world() { return world }, camera, goTo, settings, scene, input, audio } })
requestAnimationFrame((t) => { last = t; frame(t) })
