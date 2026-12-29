// The people of the Well. Each has a job and goes about it until something is heard. They go by sound, they
// get curious, angry and afraid, they help each other, and a hit does to a body what it would do to that body.
//
//   dredger   carries silt from a pit to a heap in a bucket on his back
//   winder    turns the wheel that holds the gate
//   listener  sleeps hanging upside down, and hears everything
//
// Nobody dies. Who is beaten lies down and sleeps, and may be woken by a friend.

import { castCircle, clearPath, moveCircle, touch } from './collide.ts'
import { reach, threaten } from './combat.ts'
import { easeOf } from './level.ts'
import { makeNoise } from './noise.ts'
import { define, num } from '../tuning.ts'
import { DT, type Ball, type Enemy, type EnemyKind, type Folk, type FolkMood, type World } from './types.ts'

export const People = define('People of the Well', {
  walk: num(66, 20, 300, 2, 'Carrier: walk with a load'),
  haste: num(235, 60, 600, 5, 'Carrier: run after his bucket'),
  swing: num(0.75, 0.3, 2, 0.05, 'Carrier: warning before a swing'),
  carrierHp: num(30, 5, 100, 1, 'Carrier: health'),
  winderHp: num(30, 5, 100, 1, 'Turner: health'),
  toss: num(0.85, 0.3, 2, 0.05, 'Turner: warning before a throw'),
  listenerHp: num(16, 5, 100, 1, 'Listener: health'),
  dive: num(0.65, 0.3, 2, 0.05, 'Listener: warning before a dive'),
  calm: num(0.16, 0.02, 1, 0.02, 'Nerves settle a second', 'How quickly they forget a noise'),
  help: num(5, 1, 30, 0.5, 'A friend helps after', 'Seconds a beaten one lies there before a carrier comes to wake him'),
})

export const isFolk = (k: EnemyKind): boolean => k === 'dredger' || k === 'winder' || k === 'listener'
export const folkRadius = (k: EnemyKind): number => (k === 'listener' ? 24 : 34)

export function makeFolk(w: World, kind: EnemyKind, x: number, y: number): Enemy {
  const hp = Math.round((kind === 'dredger' ? People.carrierHp : kind === 'winder' ? People.winderHp : People.listenerHp) * easeOf(w).health)
  const f: Folk = {
    mood: kind === 'dredger' ? 'work' : kind === 'winder' ? 'crank' : 'hang', t: 0, dur: 1, nerve: 0, tx: x, ty: y, heard: 9, toHeap: true, fill: 0.4,
    load: { on: kind === 'dredger', x, y, vx: 0, vy: 0, a: 0, va: 0 }, wheel: 0, spin: 1.1, perch: -1, helped: false, seed: w.rand() * 100, met: [0, 0], cool: 1,
  }
  return {
    id: w.nextId++, kind, x, y, px: x, py: y, vx: 0, vy: 0, r: folkRadius(kind), face: w.rand() < 0.5 ? -1 : 1, hp, maxHp: hp, act: 'work', actT: 0, actDur: 1,
    aimX: x, aimY: y, armor: 0, grounded: false, airT: 0, hitT: 99, hitDx: 0, hitDy: 0, hitBy: [0, 0], token: false, homeX: x, homeY: y, ai: {}, folk: f,
  }
}

/** What the rest of the game needs to know about a mood: is it a warning, a blow, or neither. */
const ACT: Partial<Record<FolkMood, Enemy['act']>> = { wind: 'windup', aimToss: 'windup', poise: 'windup', swing: 'attack', dive: 'attack', listen: 'listen', look: 'move', rest: 'recover', reel: 'stagger', fallen: 'stagger', ride: 'stagger', dizzy: 'stagger', tumble: 'stagger' }
function feel(w: World, e: Enemy, mood: FolkMood, dur = 1): void {
  const f = e.folk!
  f.mood = mood; f.t = 0; f.dur = Math.max(dur, DT)
  e.act = ACT[mood] ?? 'work'
  e.actT = 0; e.actDur = f.dur
  if (e.act === 'windup') w.events.push({ type: 'windup', enemy: e.id, kind: e.kind, x: e.x, y: e.y, dur })
  if (mood === 'listen') w.events.push({ type: 'heard', enemy: e.id, kind: e.kind, x: e.x, y: e.y })
}

const near = (w: World, x: number, y: number): { b: Ball; d: number } => {
  const [p, q] = w.balls, a = Math.hypot(p.x - x, p.y - y), c = Math.hypot(q.x - x, q.y - y)
  return a < c ? { b: p, d: a } : { b: q, d: c }
}
const towards = (v: number, goal: number, step: number): number => v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step)

/** Anything new to hear? Remembers where it was. Loud and close weighs more. */
function hear(w: World, e: Enemy, sharp = 1): number {
  const f = e.folk!
  let much = 0
  f.heard += DT
  for (const n of w.noises) {
    const d = Math.hypot(n.x - e.x, n.y - e.y), far = n.reach * sharp
    // Sound takes its time to arrive.
    if (d > far || Math.abs(n.t - d / 2600) > DT) continue
    const k = n.loud * (1.15 - 0.75 * (d / far))
    if (k > much) { much = k; f.tx = n.x; f.ty = n.y }
  }
  if (much > 0) { f.nerve = Math.min(1.6, f.nerve + much * 0.55); f.heard = 0 }
  return much
}

export function stepFolk(w: World, e: Enemy): void {
  const f = e.folk!
  e.px = e.x; e.py = e.y
  f.t += DT; e.actT += DT; e.hitT += DT
  f.cool = Math.max(0, f.cool - DT / easeOf(w).pause)
  f.nerve = Math.max(0, f.nerve - People.calm * DT)
  for (const i of [0, 1] as const) e.hitBy[i] = Math.max(0, e.hitBy[i] - DT)
  // For the music: only somebody upset is a danger.
  e.ai.awake = f.nerve > 0.45 && f.mood !== 'sleep' ? 1 : 0
  if (e.kind === 'dredger') dredger(w, e, f)
  else if (e.kind === 'winder') winder(w, e, f)
  else listener(w, e, f)
  bucket(w, f)
}

/** Walks, falls and slides like anything with weight. go: where to, or 0. Stops at edges unless it was thrown. */
function body(w: World, e: Enemy, go: number, grip = 900): void {
  if (go && e.grounded) {
    const ahead = castCircle(w.solids, e.x + Math.sign(go) * (e.r + 10), e.y, 0, 1, 6, e.r + 60)
    if (ahead > e.r + 50 || touch(w.solids, e.x + Math.sign(go) * 8, e.y - 6, e.r * 0.9)) { go = 0; e.folk!.toHeap = !e.folk!.toHeap }
  }
  e.vx = towards(e.vx, go, (e.grounded ? grip : 200) * DT)
  e.vy = Math.min(e.vy + 2300 * DT, 1500)
  e.grounded = false
  moveCircle(w.solids, e, (c, into) => {
    if (c.ny < -0.6) { e.grounded = true; if (into > 420) makeNoise(w, c.x, c.y, 220, 0.25) }
    const soft = into > 300 ? 0.3 : 0
    e.vx += c.nx * into * (1 + soft); e.vy += c.ny * into * (1 + soft)
  })
  e.airT = e.grounded ? 0 : e.airT + DT
}

/** The bucket once it has come off: a thing of its own that rolls and rings. */
function bucket(w: World, f: Folk): void {
  const b = f.load
  if (b.on) return
  b.vy += 2100 * DT
  const m = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: 15 }
  let floor = false
  moveCircle(w.solids, m, (c, into) => {
    if (into > 260) makeNoise(w, c.x, c.y, 260, 0.3)
    if (c.ny < -0.6) floor = true
    m.vx += c.nx * into * 1.4; m.vy += c.ny * into * (into > 160 ? 1.4 : 1)
  })
  b.x = m.x; b.y = m.y; b.vx = floor ? towards(m.vx, 0, 340 * DT) : m.vx; b.vy = m.vy
  b.va = floor ? b.vx / 15 : b.va
  b.a += b.va * DT
}

function strikeAt(w: World, e: Enemy, x: number, y: number, r: number, dx: number, dy: number, cause: string): 'parry' | 'hurt' | 'no' {
  const f = e.folk!
  for (const b of w.balls) {
    if (f.met[b.id] || Math.hypot(b.x - x, b.y - y) > r + reach(b)) continue
    const how = threaten(w, b.id, { x, y, dx, dy, cause, what: 'body' })
    if (how === 'safe') continue
    f.met[b.id] = 1
    if (how === 'parry') return 'parry'
    if (how === 'hurt') return 'hurt'
  }
  return 'no'
}

// --- the carrier -------------------------------------------------------------------------

function dredger(w: World, e: Enemy, f: Folk): void {
  const calm = f.mood === 'work' || f.mood === 'scoop' || f.mood === 'dump' || f.mood === 'search' || f.mood === 'help'
  const loud = hear(w, e), n = near(w, e.x, e.y)
  if (loud > 0.1 && (calm || f.mood === 'look')) {
    if (calm) feel(w, e, 'listen', 0.55 + 0.35 * (1 - Math.min(1, f.nerve)))
    e.face = f.tx > e.x ? 1 : -1
  }
  const pit = e.homeX - 330, heap = e.homeX + 330
  switch (f.mood) {
    case 'work': {
      if (!f.load.on) { feel(w, e, 'fetch'); break }
      const friend = f.cool <= 0 ? w.enemies.find((o) => o !== e && o.kind === 'dredger' && o.folk!.mood === 'sleep' && !o.folk!.helped && o.folk!.t > People.help && Math.abs(o.x - e.x) < 1500 && Math.abs(o.y - e.y) < 160) : undefined
      if (friend) { f.tx = friend.x; f.perch = -1; feel(w, e, 'help', 12); break }
      const to = f.toHeap ? heap : pit
      e.face = to > e.x ? 1 : -1
      body(w, e, e.face * (f.fill > 0.5 ? People.walk : People.walk * 1.45))
      if (Math.abs(to - e.x) < 14 || (Math.abs(e.vx) < 4 && f.t > 1.2)) feel(w, e, f.toHeap ? 'dump' : 'scoop', f.toHeap ? 1.3 : 1.7)
      return
    }
    case 'scoop': f.fill = Math.min(1, f.fill + DT / f.dur); if (f.t > f.dur) { f.toHeap = true; feel(w, e, 'work') } break
    case 'dump':
      if (f.fill > 0.5 && f.t > f.dur * 0.5) { f.fill = 0; makeNoise(w, e.x, e.y, 200, 0.2) }
      if (f.t > f.dur) { f.fill = 0; f.toHeap = false; feel(w, e, 'work') }
      break
    case 'listen': if (f.t > f.dur) feel(w, e, 'look', 5); break
    case 'look': {
      // Comes to see what that was, carefully.
      const d = f.tx - e.x
      e.face = d > 0 ? 1 : -1
      if (n.d < 200 && f.nerve > 0.3 && Math.abs(n.b.y - e.y) < 130 && f.cool <= 0) { e.face = n.b.x > e.x ? 1 : -1; e.aimX = n.b.x; e.aimY = n.b.y; f.met = [0, 0]; feel(w, e, 'wind', People.swing * easeOf(w).warn); break }
      if (Math.abs(d) < 90 || f.t > f.dur) { feel(w, e, 'search', 1.6); break }
      body(w, e, e.face * 92)
      return
    }
    case 'search': if (f.t > f.dur) feel(w, e, f.load.on ? 'work' : 'fetch'); break
    case 'wind': if (f.t > f.dur) { feel(w, e, 'swing', 0.26); w.events.push({ type: 'attack', enemy: e.id, kind: e.kind, x: e.x, y: e.y, dx: e.face, dy: 0 }); e.vx = e.face * 150 } break
    case 'swing': {
      // Bucket or bare arm, it comes round in an arc from behind him.
      const k = f.t / f.dur, a = -2.4 + 3.1 * k, long = f.load.on ? 96 : 66, x = e.x + e.face * Math.cos(a) * long * (k > 0.35 ? 1 : 0.5), y = e.y + Math.sin(a) * long * 0.9
      if (k > 0.3 && strikeAt(w, e, x, y, f.load.on ? 34 : 22, e.face, -0.25, "a carrier's bucket") === 'parry') { knock(w, e, f, -e.face, 1); break }
      if (f.t > f.dur) { if (f.load.on && f.fill > 0.3) { f.fill = 0; makeNoise(w, e.x + e.face * 80, e.y, 260, 0.35) } f.cool = 1.1; feel(w, e, 'rest', 1.15) }
      break
    }
    case 'rest': if (f.t > f.dur) feel(w, e, f.nerve > 0.3 ? 'look' : 'work', 4); break
    case 'reel': body(w, e, 0, 420); if (f.t > f.dur && e.grounded) feel(w, e, f.load.on ? 'look' : 'fetch', 4); return
    case 'fallen': body(w, e, 0, 500); if (f.t > f.dur) feel(w, e, f.load.on ? 'look' : 'fetch', 4); return
    case 'fetch': {
      // Nothing matters now but the bucket.
      const d = f.load.x - e.x
      e.face = d > 0 ? 1 : -1
      if (Math.abs(d) < 26 && e.grounded) { feel(w, e, 'pick', 0.7); break }
      body(w, e, e.face * People.haste, 1500)
      if (f.t > 7) { f.load.x = e.x; f.load.y = e.y } // it lies where he cannot get to: he finds another
      return
    }
    case 'pick': f.load.x = e.x; if (f.t > f.dur) { f.load.on = true; f.fill = 0; feel(w, e, f.nerve > 0.5 ? 'look' : 'work', 4) } break
    case 'help': {
      const o = w.enemies.find((q) => q.kind === 'dredger' && q !== e && q.folk!.mood === 'sleep' && Math.abs(q.x - f.tx) < 60)
      if (!o || f.t > f.dur) { f.cool = 4; feel(w, e, 'work'); break }
      const d = o.x - e.x
      e.face = d > 0 ? 1 : -1
      if (Math.abs(d) > 62) { body(w, e, e.face * 120); f.perch = -1; return }
      feel(w, e, 'nudge', 1.5)
      break
    }
    case 'nudge': if (f.t > f.dur) {
      const o = w.enemies.find((q) => q.kind === 'dredger' && q !== e && q.folk!.mood === 'sleep' && Math.abs(q.x - e.x) < 90)
      if (o) { o.folk!.helped = true; o.hp = Math.ceil(o.maxHp * 0.45); o.folk!.nerve = 0; feel(w, o, 'search', 1.4); w.events.push({ type: 'wake', ball: 0, x: o.x, y: o.y }) }
      f.cool = 6
      feel(w, e, 'work')
    } break
    case 'blind': {
      // His hood is over his eyes: he runs, but not where he thinks.
      if (Math.floor(f.t * 2.2) !== Math.floor((f.t - DT) * 2.2)) e.face = Math.sin(f.seed + Math.floor(f.t * 2.2) * 2.1) > 0 ? 1 : -1
      body(w, e, e.face * 170, 1300)
      if (f.t > f.dur) feel(w, e, f.load.on ? 'look' : 'fetch', 3)
      return
    }
    default:
  }
  body(w, e, 0)
}

/** Loses his footing. power 1 is a heavy hit. */
function knock(w: World, e: Enemy, f: Folk, dir: number, power: number): void {
  e.vx = dir * (150 + 230 * power)
  e.vy = -120 - 200 * power
  e.grounded = false
  // A full bucket on the back pulls whoever is pushed backwards over, and he lies there like a beetle.
  const over = f.load.on && f.fill > 0.4 && dir === -e.face
  if (over || power > 0.8) feel(w, e, 'fallen', over ? 2.3 : 1.2)
  else feel(w, e, 'reel', 0.5)
}

// --- the turner --------------------------------------------------------------------------

function winder(w: World, e: Enemy, f: Folk): void {
  const hub = w.decor.find((d) => d.kind === 'wheel' && Math.abs(d.x - e.homeX) < 400), hx = hub?.x ?? e.homeX, hy = hub?.y ?? e.homeY, R = 150 * (hub?.size ?? 1) * 0.86
  const loud = hear(w, e), n = near(w, e.x, e.y), gate = w.solids.find((s) => s.kind === 'gate' && Math.abs(s.x0 - hx) < 700)
  // Whoever turns the wheel holds the gate. While it runs back, the gate is up.
  if (gate) gate.on = f.spin > 0.2 && f.mood !== 'dizzy' && f.mood !== 'back'
  if (loud > 0.1 && f.mood === 'crank') { e.face = f.tx > e.x ? 1 : -1; if (f.nerve > 0.5) { feel(w, e, 'glance', 0.7) } }
  switch (f.mood) {
    case 'crank': case 'glance': {
      // The more nervous he is, the faster he turns.
      f.spin = towards(f.spin, 1.0 + f.nerve * 1.5, 2.2 * DT)
      const at = hx - 74
      body(w, e, Math.abs(at - e.x) > 6 ? Math.sign(at - e.x) * 90 : 0)
      if (f.mood === 'glance' && f.t > f.dur) {
        if (n.d < 620 && f.cool <= 0 && clearPath(w.solids, e.x, e.y - 20, n.b.x, n.b.y, 10)) { e.aimX = n.b.x; e.aimY = n.b.y; e.face = n.b.x > e.x ? 1 : -1; feel(w, e, 'aimToss', People.toss * easeOf(w).warn) } else feel(w, e, 'crank')
      }
      break
    }
    case 'aimToss':
      f.spin = towards(f.spin, 0.4, 3 * DT)
      body(w, e, 0)
      if (f.t < f.dur * 0.5) { e.aimX = n.b.x; e.aimY = n.b.y }
      if (f.t > f.dur) {
        const l = Math.hypot(e.aimX - e.x, e.aimY - e.y + 20) || 1, dx = (e.aimX - e.x) / l, dy = (e.aimY - e.y + 20) / l, v = 380 * easeOf(w).pace
        w.shots.push({ id: w.nextId++, x: e.x + dx * 40, y: e.y - 20 + dy * 40, px: e.x + dx * 40, py: e.y - 20 + dy * 40, vx: dx * v, vy: dy * v, r: 14, from: e.id, side: 'enemy', life: 6, dmg: 16 })
        w.events.push({ type: 'attack', enemy: e.id, kind: e.kind, x: e.x, y: e.y - 20, dx, dy })
        f.cool = 2.4; feel(w, e, 'crank')
      }
      break
    case 'ride': {
      // He never lets go of the handle, whatever happens to the wheel.
      f.spin = towards(f.spin, 0, 4.6 * DT)
      const a = f.wheel + f.seed
      e.vx = e.vy = 0
      e.x += (hx + Math.cos(a) * R - e.x) * 0.4; e.y += (hy + Math.sin(a) * R - e.y) * 0.4
      if (Math.abs(f.spin) < 0.9) { e.vx = -Math.sin(a) * f.spin * R; e.vy = -140; feel(w, e, 'dizzy', 2.4) }
      break
    }
    case 'dizzy': f.spin = towards(f.spin, 0, 6 * DT); body(w, e, 0, 500); if (f.t > f.dur) feel(w, e, 'back'); break
    case 'back': {
      const at = hx - 74
      e.face = at > e.x ? 1 : -1
      body(w, e, Math.sign(at - e.x) * 120)
      if (Math.abs(at - e.x) < 10 || f.t > 5) feel(w, e, 'crank')
      break
    }
    default: f.spin = towards(f.spin, 0, 3 * DT); body(w, e, 0)
  }
  f.wheel += f.spin * DT
}

// --- the listener ------------------------------------------------------------------------

function listener(w: World, e: Enemy, f: Folk): void {
  const loud = hear(w, e, 1.5), n = near(w, e.x, e.y)
  const fly = (x: number, y: number, v: number, ease = 3.2): void => {
    const dx = x - e.x, dy = y - e.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 120), flap = Math.sin((w.t + f.seed) * 9) * 60
    e.vx += ((dx / l) * v * k - e.vx) * Math.min(1, ease * DT); e.vy += ((dy / l) * v * k + flap - e.vy) * Math.min(1, ease * DT)
    moveCircle(w.solids, e, (c, into) => { e.vx += c.nx * into * 1.3; e.vy += c.ny * into * 1.3 })
    if (Math.abs(e.vx) > 24) e.face = e.vx > 0 ? 1 : -1
  }
  const clash = w.events.some((q) => q.type === 'clash' && Math.hypot(q.x - e.x, q.y - e.y) < 520)
  if (clash && f.mood !== 'sleep' && f.mood !== 'tumble') { w.events.push({ type: 'part', what: 'ears', enemy: e.id, x: e.x, y: e.y, dx: 0, dy: -1 }); f.perch = -1; feel(w, e, 'tumble', 2.8) }
  switch (f.mood) {
    case 'hang':
      e.x += (e.homeX - e.x) * 0.1; e.y += (e.homeY - e.y) * 0.1; e.vx = e.vy = 0
      if (loud > 0.1) e.face = f.tx > e.x ? 1 : -1
      if (f.nerve > 0.62 || (loud > 0.3 && n.d < 200)) feel(w, e, 'startle', 0.45)
      break
    case 'startle': e.vy = towards(e.vy, f.t < 0.2 ? 240 : -120, 2600 * DT); e.vx *= 0.94; moveCircle(w.solids, e, (c, into) => { e.vx += c.nx * into; e.vy += c.ny * into }); if (f.t > f.dur) { f.dur = 1; feel(w, e, 'flutter', 9) } break
    case 'flutter': {
      // Keeps an eye, or rather an ear, on it from a safe distance.
      const a = (w.t + f.seed) * 0.9
      fly(f.tx + Math.cos(a) * 190, f.ty - 230 + Math.sin(a * 1.7) * 46, 330)
      if (f.nerve > 1.05 && f.cool <= 0 && f.heard < 0.5) { e.aimX = f.tx; e.aimY = f.ty; f.met = [0, 0]; feel(w, e, 'poise', People.dive * easeOf(w).warn); break }
      if (f.heard > 3.2 && f.nerve < 0.5) feel(w, e, w.balls.some((b) => b.restT > 0.6 && Math.hypot(b.x - e.x, b.y - e.y) < 700) ? 'curious' : 'home', 9)
      break
    }
    case 'curious': {
      const b = w.balls.filter((q) => q.restT > 0.4 && !q.down).sort((p, q) => Math.hypot(p.x - e.x, p.y - e.y) - Math.hypot(q.x - e.x, q.y - e.y))[0]
      if (loud > 0.12 || !b) { feel(w, e, b ? 'startle' : 'home', 0.4); break }
      fly(b.x, b.y - b.r - e.r + 4, 170, 2.4)
      if (Math.hypot(b.x - e.x, b.y - b.r - e.r + 4 - e.y) < 16) { f.perch = b.id; feel(w, e, 'perch', 30) }
      break
    }
    case 'perch': {
      const b = w.balls[f.perch as 0 | 1]
      e.vx = e.vy = 0; e.x = b.x; e.y = b.y - b.r - e.r + 6
      if (loud > 0.05 || b.mode !== 'free' || Math.abs(b.vx) > 90 || Math.abs(b.vy) > 260) { f.perch = -1; e.vy = -260; f.nerve = Math.max(f.nerve, 0.7); feel(w, e, 'startle', 0.35) }
      break
    }
    case 'poise': e.vx *= 0.93; e.vy *= 0.93; e.vy -= 40 * DT; e.face = e.aimX > e.x ? 1 : -1; if (f.t > f.dur) { const l = Math.hypot(e.aimX - e.x, e.aimY - e.y) || 1, v = 700 * easeOf(w).pace; e.vx = ((e.aimX - e.x) / l) * v; e.vy = ((e.aimY - e.y) / l) * v; feel(w, e, 'dive', Math.min(1.1, (l + 60) / v)); w.events.push({ type: 'attack', enemy: e.id, kind: e.kind, x: e.x, y: e.y, dx: e.vx / v, dy: e.vy / v }) } break
    case 'dive': {
      const v = Math.hypot(e.vx, e.vy) || 1
      let bump = false
      moveCircle(w.solids, e, (c, into) => { e.vx += c.nx * into * 1.4; e.vy += c.ny * into * 1.4; bump = true })
      if (strikeAt(w, e, e.x, e.y, e.r * 0.8, e.vx / v, e.vy / v, 'a listener') === 'parry') { e.vx *= -0.5; e.vy = -300; feel(w, e, 'tumble', 2.2); break }
      if (bump || f.t > f.dur) { f.cool = 2.6; f.nerve = 0.55; feel(w, e, 'gasp', 1.3) }
      break
    }
    case 'gasp': e.vx *= 0.92; e.vy = towards(e.vy, 30, 900 * DT); moveCircle(w.solids, e, (c, into) => { e.vx += c.nx * into; e.vy += c.ny * into }); if (f.t > f.dur) feel(w, e, 'flutter', 8); break
    case 'tumble': body(w, e, 0, 260); if (f.t > f.dur) { f.nerve = 0.4; feel(w, e, 'flutter', 6) } break
    case 'home': fly(e.homeX, e.homeY, 200, 2.4); if (loud > 0.12) feel(w, e, 'flutter', 8); else if (Math.hypot(e.homeX - e.x, e.homeY - e.y) < 14) { f.nerve = 0; feel(w, e, 'hang') } break
    default: body(w, e, 0)
  }
}

// --- being hit ---------------------------------------------------------------------------

export interface Blow { by: number; x: number; y: number; dx: number; dy: number; dmg: number; size: number; chain: number; clash: boolean }

export function hitFolk(w: World, e: Enemy, h: Blow): 'hit' | 'kill' | 'miss' {
  const f = e.folk!
  if (f.mood === 'sleep') return 'miss'
  const dir = Math.abs(h.dx) > 0.12 ? Math.sign(h.dx) : Math.sign(e.x - h.x) || 1, behind = dir === e.face, above = h.y < e.y - e.r * 0.62 && h.dy > 0.35
  let dmg = h.dmg, part = ''
  if (e.kind === 'dredger' && f.load.on && (behind || h.clash) && !above) { part = 'bucket'; dmg *= 0.6 }
  else if (e.kind === 'winder' && f.mood !== 'ride') part = 'crank'
  else if (f.mood === 'fallen' || f.mood === 'tumble' || f.mood === 'dizzy') dmg *= 1.5
  e.hitT = 0; e.hitDx = h.dx; e.hitDy = h.dy
  f.nerve = Math.min(1.6, f.nerve + 0.6)
  f.perch = -1
  e.hp -= dmg
  w.events.push({ type: 'hit', enemy: e.id, kind: e.kind, by: h.by as -1 | 0 | 1, x: h.x, y: h.y, dx: h.dx, dy: h.dy, dmg: Math.round(dmg), size: h.size, weak: dmg > h.dmg, chain: h.chain, clash: h.clash })
  if (part) w.events.push({ type: 'part', what: part, enemy: e.id, x: h.x, y: h.y, dx: h.dx, dy: h.dy })
  if (part === 'bucket') loseBucket(e, f, dir)
  if (e.hp <= 0) {
    if (e.kind === 'dredger' && f.load.on) loseBucket(e, f, dir)
    e.vx = dir * 160; e.vy = -220; e.grounded = false
    f.mood = 'sleep'; f.t = 0
    // 'dead' to everybody else, so nothing aims at a sleeper, and for longer than anyone will play.
    e.act = 'dead'; e.actT = 0; e.actDur = 1e9
    for (const o of w.enemies) if (o !== e && o.folk && o.folk.mood !== 'sleep' && Math.hypot(o.x - e.x, o.y - e.y) < 460) { o.folk.nerve = Math.min(1.6, o.folk.nerve + 0.35); if (o.kind === 'listener' && (o.folk.mood === 'hang' || o.folk.mood === 'perch' || o.folk.mood === 'curious')) feel(w, o, 'startle', 0.45) }
    w.events.push({ type: 'sleep', enemy: e.id, kind: e.kind, x: e.x, y: e.y }, { type: 'kill', enemy: e.id, kind: e.kind, x: h.x, y: h.y, dx: h.dx, dy: h.dy, overkill: 0, last: false, how: h.by < 0 ? 'shot' : 'ball' })
    return 'kill'
  }
  if (e.kind === 'dredger') {
    if (above) { e.vy = 0; feel(w, e, 'blind', 1.9) }
    else if (part === 'bucket') { e.vx = dir * 240; e.vy = -150; e.grounded = false; feel(w, e, 'fallen', 1.1) }
    else knock(w, e, f, dir, h.clash ? 1 : h.size)
  } else if (e.kind === 'winder') {
    if (f.mood === 'dizzy' || f.mood === 'back') { e.vx = dir * 220; e.vy = -170; e.grounded = false; feel(w, e, 'dizzy', 1.5) }
    else { const hub = w.decor.find((d) => d.kind === 'wheel' && Math.abs(d.x - e.homeX) < 400); f.seed = Math.atan2(e.y - (hub?.y ?? e.y), e.x - (hub?.x ?? e.x)) - f.wheel; f.spin = dir * (7.5 + 5 * h.size); feel(w, e, 'ride', 6) }
  } else { e.vx = h.dx * 420; e.vy = h.dy * 300 - 200; feel(w, e, 'tumble', 1.7) }
  return 'hit'
}

function loseBucket(e: Enemy, f: Folk, dir: number): void {
  const b = f.load
  if (!b.on) return
  b.on = false
  b.x = e.x - e.face * 22; b.y = e.y - 26
  b.vx = dir * 330; b.vy = -420; b.va = dir * 9
}
