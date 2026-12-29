// The lab: a dozen different rules for the same two balls, on the same course, one key apart.

import '../style.css'
import { Audio } from '../audio/audio.ts'
import { Camera } from '../fx/camera.ts'
import { Effects } from '../fx/effects.ts'
import { createPainter } from '../gfx/painter.ts'
import { Scene } from '../gfx/scene.ts'
import { settings } from '../settings.ts'
import { DT } from '../sim/types.ts'
import { IDEAS } from './ideas.ts'
import { noKeys } from './kit.ts'
import { back, begin, step, type Run } from './run.ts'

settings.preview = 'off' // every idea draws its own lines
settings.volume.music = 0.3
settings.volume.all = 0.7

const el = (id: string): HTMLElement => document.getElementById(id)!
const painter = createPainter(el('screen') as HTMLCanvasElement)
const scene = new Scene(), camera = new Camera(), effects = new Effects(scene), audio = new Audio()
const keys = noKeys()
let run: Run, at = 0, owed = 0, last = 0, still = false

function choose(n: number, keep = true): void {
  at = (n + IDEAS.length) % IDEAS.length
  const idea = IDEAS[at]!, spot = keep && run ? run.w.spawn : undefined
  run = begin(idea, spot)
  owed = 0
  Object.assign(keys, noKeys())
  scene.build(run.w)
  effects.clear()
  camera.snap(run.w)
  try { localStorage.setItem('carom.lab', String(at)) } catch { /* private window */ }
  el('name').textContent = idea.name
  el('how').textContent = idea.how
  el('keys').replaceChildren(...idea.keys.map(([key, what]) => {
    const row = document.createElement('span'), cap = document.createElement('kbd')
    cap.textContent = key
    // Ink's keys are black, Chalk's white, anything for both is plain.
    cap.className = /^F$|^D$/.test(key) ? 'ink' : /^[JK]$/.test(key) ? 'chalk' : ''
    row.append(cap, ` ${what}`)
    return row
  }))
  document.querySelectorAll<HTMLElement>('#list button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)))
}

const NUMBER = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal']
const SHOWN = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=']
el('list').replaceChildren(...IDEAS.map((idea, i) => {
  const b = document.createElement('button'), n = document.createElement('i')
  n.textContent = SHOWN[i]!
  b.append(n, idea.name)
  b.tabIndex = -1
  b.addEventListener('mousedown', (e) => e.preventDefault())
  b.addEventListener('click', () => choose(i))
  return b
}))

const DOWN: Record<string, 'f' | 'j' | 'd' | 'k' | 'space'> = { KeyF: 'f', KeyJ: 'j', KeyD: 'd', KeyK: 'k', Space: 'space' }
const HELD: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' }
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  audio.unlock()
  if (DOWN[e.code] || HELD[e.code]) e.preventDefault()
  if (HELD[e.code]) keys[HELD[e.code]!] = true
  if (e.repeat) return // one click, one effect
  if (DOWN[e.code]) keys[DOWN[e.code]!] = true
  const n = NUMBER.indexOf(e.code)
  if (n >= 0) choose(n)
  else if (e.code === 'KeyN' || e.code === 'BracketRight') choose(at + 1)
  else if (e.code === 'KeyB' || e.code === 'BracketLeft') choose(at - 1)
  else if (e.code === 'KeyR') back(run)
  else if (e.code === 'Backspace') { e.preventDefault(); choose(at, false) }
})
addEventListener('keyup', (e) => { if (HELD[e.code]) keys[HELD[e.code]!] = false })
addEventListener('pointerdown', () => audio.unlock())
const halt = (on: boolean): void => { still = on; Object.assign(keys, noKeys()); el('paused').hidden = !on }
addEventListener('blur', () => halt(true))
addEventListener('focus', () => halt(false))
document.addEventListener('visibilitychange', () => halt(document.hidden))
el('paused').addEventListener('click', () => halt(false))

const resize = (): void => painter.resize(innerWidth, innerHeight, settings.resolution)
addEventListener('resize', resize)

function frame(now: number): void {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), w = run.w
  last = now
  if (!still) {
    owed = Math.min(owed + dt * (w.slow.t > 0 ? w.slow.scale : 1), DT * 14)
    w.slow.t = Math.max(0, w.slow.t - dt)
    while (owed >= DT) { step(run, keys); owed -= DT }
    const events = w.events
    w.events = []
    for (const e of events) { scene.event(e, w); camera.event(e, w); effects.event(e, w); audio.event(e, w, camera.view) }
    scene.update(w, dt)
    camera.update(w, dt, innerWidth / innerHeight)
    effects.update(w, dt)
  }
  audio.update(w, camera.view, dt, still)
  const a = w.freeze > 0 ? 1 : owed / DT, v = camera.view
  painter.begin(v)
  painter.space('world')
  scene.back(painter, w, a, v)
  effects.under(painter, w, a, v)
  run.idea.draw?.(painter, w, run.s, a)
  scene.actors(painter, w, a, v)
  effects.over(painter, w, a, v)
  painter.end()
}

await painter.ready
resize()
let saved = 0
try { saved = Number(localStorage.getItem('carom.lab')) || 0 } catch { /* private window */ }
choose(saved, false)
el('boot').remove()
void audio.load()
requestAnimationFrame((t) => { last = t; frame(t) })
