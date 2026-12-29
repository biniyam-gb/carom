# Carom: design and how the code fits together

Read BRIEF.md first. This is stage 1, the greybox test room: flat shapes, no levels, no final art, but the feel should already be excellent.

## The rules

*Rebuilt on 2026-12-29. The client: "it becomes less a matter of skill and more a matter of luck ... the player does not have any sense of ownership". Measured: pressing 40 ms earlier or later moved the end of a four-strike rally by 1283 px, and pressing at random won 11 of 16 fights. The aim now: **you always know what a press will do, the same press always does the same, and pressing without thinking gets you nowhere.***

**Ink** (black, left hand) and **Chalk** (white, right hand). No walking, no steering. Slow enough to think: about one decision every half second.

- **Jump**: one fixed height, straight up.
- **Strike**: the ball flies to its partner, takes its place and stops there. The partner is thrown **away from the striker** in one of five fixed arcs, chosen by where it was at the moment of the press: *level* (a low arc, always 400 px), *high* (400 px and over a wall 250 high), *up*, *dive*, *stomp*. The arc is decided by the press and shown before it, with a mark where the ball will end up. While its partner is on the way, the struck ball waits in the air, so nothing can change any more.
- **Rubber.** A thrown ball bounces and rolls out, always the same way for the same shot, and the line shows it. Hitting an enemy sends it back behind where it was struck. Each ball has one strike; it comes back by landing, by being struck, or by hitting something. The striker follows through by a fixed amount.
- **On the beat.** A strike pressed just as the ball is ready (as it lands, or comes down behind its partner) is *clean*: more damage, a brighter sound, and the next one brighter still. Late is just normal. Pressing too early is a *fumble*: the chain is lost and that ball needs a moment. Mashing only fumbles.
- **Going further is up to you.** A jump pressed as a flying ball lands makes it *skip* on by a fixed step. The same at a wall is a *wall kick*. A strike from above is a *stomp*, and the striker always bounces to the same height. Both jumping together is a *twin leap*. Each has one fixed result.
- **Clash**: both strikes at the same moment. They meet in the middle with double damage for whoever is there, and each goes back to where it started.
- **Parry**: an attack that meets a ball in the first moment of its flight goes back to where it came from. Later than that it is only knocked away.
- **Rest**: when both balls lie still near each other for a while and enough clean hits have been made, one pip heals. Standing still is the price.
- **Freeze**: one press stops time, as in FTL; give orders, press again.
- **Health**: three to five pips a ball, by level. A ball at zero is down; hitting enemies with it wakes it. Both down: back to the last resting place, or to the wave reached.
- Only attacks hurt.

## The code

TypeScript, Vite, WebGL2, no game engine, no runtime dependency except two fonts. One canvas.

`main.ts` runs fixed 120 Hz steps, drains `world.events` once per frame and hands each event to camera, effects, HUD, audio, rumble. Drawing blends between the last two steps.

| Part | Files | Rule |
|---|---|---|
| Simulation | `src/sim/` | Pure and deterministic. No DOM, no drawing, no sound, no `Math.random`. Reports through `world.events`. Must run in Node. |
| Drawing | `src/gfx/` | The painter and the scene (terrain, balls, enemies, shots). Reads the world, never changes it. |
| Effects | `src/fx/` | Camera, particles, decals, trails, big words, HUD. |
| Audio | `src/audio/`, `public/sounds/` | Real recordings only, all CC0, listed in `CREDITS.md`. |
| Input | `src/input/` | Keyboard and controller to presses, prompts' key names, rumble. |
| Interface | `src/ui/`, `src/style.css` | Pause, settings, rebinding, debug menu. HTML over the canvas. |
| Shared | `src/tuning.ts`, `src/settings.ts`, `src/palette.ts`, `src/gfx/api.ts`, `src/sim/types.ts`, `src/sim/collide.ts` | Change only through the lead. |

### Interfaces between the parts

```ts
// src/sim/combat.ts (lead)
threaten(w, ball, { x, y, dx, dy, cause, what: 'shot' | 'body' }): 'parry' | 'deflect' | 'hurt' | 'safe'
  // an attack touches a ball. Handles the ball's side completely (damage, mercy time, parry event, hitstop, healing).
hitstop(w, seconds)
// src/sim/enemies.ts (enemy agent)
spawnEnemy(w, kind, x, y): Enemy
stepEnemies(w): void          // thinking, moving, attacking, dying; calls threaten()
stepShots(w): void            // flight, terrain, balls through threaten(), enemies once returned
hitEnemy(w, e, { by, x, y, dx, dy, dmg, size, chain, clash }): 'armor' | 'hit' | 'kill' | 'miss'
  // a hot or seeking ball touches an enemy (the ball code finds the contact and bounces the ball)
// src/sim/fight.ts (enemy agent)
startFight(w, waves?): void
stepFight(w): void            // waves, rests, attack tokens, gates, w.fight.intensity
// src/sim/world.ts (lead)
createWorld(room, seed): World; step(w, presses: Press[]): void
// src/sim/balls.ts (lead)
preview(w, striker: BallId): { pts: number[]; n: number; ok: boolean; ghost: boolean; dx: number; dy: number }

// src/gfx/ (gfx agent)
createPainter(canvas): Painter & { begin(view: View): void; end(): void; resize(cssW, cssH, scale): void; ready: Promise<void> }
class Scene { build(w: World): void            // terrain meshes, when a room loads
              event(e: SimEvent, w: World): void
              update(w: World, dt: number): void  // real seconds; springs, wobble, blinking
              back(p: Painter, w: World, a: number, v: View): void    // sky, parallax, terrain, props
              actors(p: Painter, w: World, a: number, v: View): void  // enemies, shots, balls
              impact: { t: number; x: number; y: number; dx: number; dy: number } }  // set by effects: while t > 0 draw the high-contrast impact frame
// src/fx/ (effects agent)
class Camera { view: View; event(e, w); update(w, dt, aspect): void; snap(w) }
class Effects { constructor(scene: Scene); event(e, w); update(w, dt); under(p, w, a, v); over(p, w, a, v); clear() }
class Hud { event(e, w); update(w, dt); draw(p, w, a, v, keyName: (a: Action) => string, usingPad: boolean) }
// src/audio/audio.ts (audio agent)
class Audio { unlock(): void; load(): Promise<void>; event(e, w, v: View); update(w, v, dt, paused: boolean); ui(name: 'move' | 'pick' | 'back' | 'open' | 'close'); }
// src/input/input.ts (interface agent)
class Input { drain(): Press[]; take(a: 'pause' | 'retry'): boolean; keyName(a: Action): string; usingPad: boolean; event(e: SimEvent); update(dt); clear() }
// src/ui/ui.ts (interface agent)
class Ui { constructor(hooks: UiHooks); paused: boolean; pause(); resume(); toggleDebug(); update(info: { fps, ms, world }) ; save() }
interface UiHooks { onPause(): void; onResume(): void; onRetry(): void; onSettings(): void; sound(name): void; debug: { label: string; run(): void }[] }
```

`a` is the blend between the previous and the current step (0..1): draw at `px + (x - px) * a`. While `w.freeze > 0` nothing in the simulation moves, but effects keep running on real time.

### Rules for everyone

- 60 FPS in **Firefox** on an Intel HD 520 laptop at 1080p. That machine once ran a game at 19 FPS because of a second canvas. One opaque canvas, few full-screen passes, no per-frame garbage, pools for particles.
- Effects never hide a ball, a threat or a telegraph. Colours come from `palette.ts` with one meaning each, and every meaning has a shape as well.
- Anything worth tuning goes in a `define()` group with a plain label and a one-line tip.
- Respect `settings` at the moment of use: shake, flash, slowMotion, rumble, numbers, prompts, highContrast.
- Comments explain why, in plain words. Text on screen is plain, short and never repeats itself.
- Types must pass `npx tsc --noEmit`. Import with the `.ts` ending. No enums, no parameter properties (`erasableSyntaxOnly`).

### Who draws what (since the new art direction, see ART.md)

| Files | Owner |
|---|---|
| `src/gfx/brush.ts` (2D-canvas drawing kit: ink, chalk and crayon strokes, hatching, splatter, paper grain; atlas packing) and `src/gfx/cast/` (balls, beasts, dummy, shots, telegraph marks) | character artist |
| `src/gfx/painter.ts`, `scene.ts`, paper, terrain, backdrops, props | world artist |
| `src/fx/` (effects, decals, camera, HUD) | effects artist |
| `src/ui/`, `src/style.css` | interface |

`cast/` exports `class Cast { build(p: Painter): void; event(e, w); update(w, dt); balls(p, w, a, v); enemies(p, w, a, v); shots(p, w, a, v) }`, which `Scene` calls. Until it exists, the scene keeps its current drawing.

`brush.ts` exports at least:

```ts
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
rng(seed): () => number
inkLine(c: Ctx, pts: number[], width, o?: { taper?, dry?, color?, wobble?, rand? }): void     // pressure, taper, dry edges
chalkLine(c, pts, width, o?): void       // grainy, broken by the paper's tooth
crayonLine(c, pts, width, o?): void
hatch(c, poly: number[], angle, spacing, width, o?): void    // strokes clipped to a polygon, uneven
crayonFill(c, poly, color, o?): void     // grainy fill with visible strokes
splatter(c, x, y, r, o?): void           // wet ink blot with drops
powder(c, x, y, r, o?): void             // chalk dust
paperGrain(size, seed): canvas           // tiling, neutral grey, to multiply over any paper colour
class Atlas { constructor(size); add(w, h, scale, draw: (c: Ctx) => void, ax?, ay?): Sprite; finish(p: Painter): void }
```
