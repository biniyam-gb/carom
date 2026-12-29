// The enemies as the rest of the game sees them. Each kind lives in its own enemy-*.ts file,
// what they share in enemy-core.ts, and everything about being hit in enemy-hurt.ts.
//
// Notes for whoever draws or plays sounds:
//   hit comes before kill, and both are sent for the hit that kills. A dummy never dies.
//   A shell sends attack twice: when it leaps, and when it lands (dx 0, dy 1).
//   shotGone: dx, dy is the way the splash flies, away from what the shot touched.
//   Dead enemies stay in w.enemies for a moment, flying, with act 'dead'.

import { hazardAt } from './collide.ts'
import { Foes, dealTurns, fliesNow, floorBelow, lookAround, moveFlyer, moveWalker, setAct, toward, type Kind } from './enemy-core.ts'
import { Dummy, dummy } from './enemy-dummy.ts'
import { die, takeHit, tickHurt, type Hit } from './enemy-hurt.ts'
import { ram } from './enemy-ram.ts'
import { shell } from './enemy-shell.ts'
import { moveShots, spitter } from './enemy-shots.ts'
import { wisp } from './enemy-wisp.ts'
import { folkRadius, hitFolk, isFolk, makeFolk, stepFolk } from './folk.ts'
import { easeOf } from './level.ts'
import { DT, type Enemy, type EnemyKind, type World } from './types.ts'

export { weakSpot } from './enemy-hurt.ts'

const KINDS: Record<EnemyKind, Kind> = { dummy, spitter, ram, shell, wisp, dredger: ram, winder: spitter, listener: wisp, knee: dummy, head: dummy }

export const radiusOf = (kind: EnemyKind): number => (isFolk(kind) ? folkRadius(kind) : KINDS[kind].r)

/** Seconds an enemy takes to appear. It cannot act or be hit meanwhile. */
const APPEAR = 0.8

/**
 * Adds an enemy with its middle at x, y. Before the first step it simply stands there; later it
 * appears with a spawn event. A dummy placed well above the ground hangs in the air.
 */
export function spawnEnemy(w: World, kind: EnemyKind, x: number, y: number): Enemy {
  if (isFolk(kind)) { const e = makeFolk(w, kind, x, y); w.enemies.push(e); return e }
  const k = KINDS[kind], hp = Math.max(1, Math.round(k.hp() * Foes.health * easeOf(w).health))
  const e: Enemy = {
    id: w.nextId++, kind, x, y, px: x, py: y, vx: 0, vy: 0, r: k.r, face: x > (w.balls[0].x + w.balls[1].x) / 2 ? -1 : 1,
    hp, maxHp: hp, act: 'idle', actT: 0, actDur: 1, aimX: x, aimY: y, armor: 0, grounded: false, airT: 0,
    hitT: 99, hitDx: 0, hitDy: 0, hitBy: [0, 0], token: false, homeX: x, homeY: y,
    ai: {
      awake: 0, sleep: 0, target: -1, want: 0, waited: 0, cool: 0.3 + w.rand() * 0.6, locked: 0,
      side: w.rand() < 0.5 ? -1 : 1, sideT: 0, blocked: 0, roam: w.rand() * 2, spot: x,
      go: 0, grip: 1000, gnx: 0, gny: -1, wall: 0, floor: 0, thrown: 0, flinch: 0, slip: 0,
      met0: 0, met1: 0, low: 0, down: 0, wave: 0, lost: 0, air: 0, flying: 0,
    },
  }
  if (kind === 'dummy' && floorBelow(w.solids, x, y, k.r + 60) === Infinity) e.ai.air = 1
  if (fliesNow(e, k)) e.ai.flying = 1
  k.setup?.(w, e)
  w.enemies.push(e)
  if (w.tick > 0) {
    setAct(e, 'spawn', APPEAR)
    w.events.push({ type: 'spawn', enemy: e.id, kind, x, y })
  }
  return e
}

export function hitEnemy(w: World, e: Enemy, h: Hit): 'armor' | 'hit' | 'kill' | 'miss' {
  return e.folk ? hitFolk(w, e, h) : takeHit(w, e, KINDS[e.kind], h)
}

export function stepShots(w: World): void { moveShots(w, hitEnemy) }

export function stepEnemies(w: World): void {
  dealTurns(w)
  for (const e of w.enemies) if (e.folk) stepFolk(w, e); else stepOne(w, e)
  let n = 0
  for (const e of w.enemies) if (e.act !== 'dead' || e.actT < e.actDur) w.enemies[n++] = e
  w.enemies.length = n
}

function stepOne(w: World, e: Enemy): void {
  const k = KINDS[e.kind], a = e.ai, flies = fliesNow(e, k)
  e.px = e.x
  e.py = e.y
  e.actT += DT
  a.cool -= DT / easeOf(w).pause
  tickHurt(e)
  a.want = 0
  a.go = 0
  a.grip = 1000
  if (e.act === 'dead') { moveWalker(w, e); return } // flyers fall too

  lookAround(w, e)
  if (e.act === 'spawn' || e.act === 'stagger' || e.act === 'recover') {
    if (e.actT >= e.actDur && (e.grounded || flies || e.act === 'spawn')) { setAct(e, 'idle'); a.flinch = 0 }
    else if (flies && !a.air && !a.thrown) {
      // Tired or dizzy flyers stop, and sink to where they are easy to reach.
      e.vx = toward(e.vx, 0, 1900 * DT)
      e.vy = toward(e.vy, e.act === 'stagger' ? 110 : e.act === 'recover' ? 25 : 0, 1900 * DT)
    }
  } else k.think(w, e)

  if (a.air) {
    // Hangs on an invisible rubber band.
    e.vx += (Dummy.sway * (e.homeX - e.x) - Dummy.damp * e.vx) * DT
    e.vy += (Dummy.sway * (e.homeY - e.y) - Dummy.damp * e.vy) * DT
    a.thrown = 0
  }
  if (flies) moveFlyer(w, e)
  else moveWalker(w, e)
  if (e.kind === 'dummy') { dummyCare(w, e); return }
  if (e.act !== 'spawn') outside(w, e)
}

/** Spikes and pits finish any enemy, whoever pushed it there. */
function outside(w: World, e: Enemy): void {
  const c = hazardAt(w.solids, e.x, e.y, e.r * 0.85)
  if (c) {
    die(w, e, 'hazard', c.x, c.y, c.nx, c.ny, 0.5)
    e.vx = e.vx * 0.3 + c.nx * 300
    e.vy = e.vy * 0.3 + c.ny * 420
    e.grounded = false
  } else if (e.y - e.r > w.bounds.y1 || e.x < w.bounds.x0 - 300 || e.x > w.bounds.x1 + 300) die(w, e, 'pit', e.x, w.bounds.y1, 0, -1, 0.5)
}

function dummyCare(w: World, e: Enemy): void {
  if (e.hitT > Dummy.heal) e.hp = e.maxHp
  const far = Math.hypot(e.x - e.homeX, e.y - e.homeY) > (e.ai.air ? 400 : 70)
  e.ai.lost = far && e.hitT > 1 ? e.ai.lost + DT : 0
  // Fallen somewhere it cannot walk back from: appear at home again.
  if (e.ai.lost < 3 && e.y < w.bounds.y1 + 60 && !hazardAt(w.solids, e.x, e.y, e.r * 0.85)) return
  e.x = e.px = e.homeX
  e.y = e.py = e.homeY
  e.vx = e.vy = e.ai.lost = e.ai.thrown = 0
  e.hp = e.maxHp
  setAct(e, 'spawn', APPEAR)
  w.events.push({ type: 'spawn', enemy: e.id, kind: 'dummy', x: e.x, y: e.y })
}
