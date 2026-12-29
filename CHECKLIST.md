# The feature list, item by item

**In** means it is in the test room now. **Slice** means it needs a real level or final art, so it waits for the vertical slice. **Later** means it depends on the long-term structure (campaign, roguelite runs or score attack), which is still open. **No** means it does not fit, with the reason.

## Movement feel

| Item | | |
|---|---|---|
| Coyote time | In | 0.1 s. Debug menu > Movement |
| Jump buffering | In | 0.15 s |
| Variable jump height | No | It needs a held button, and you ruled that out: one click, one effect. The jump has one fixed height, and hitting a jumping ball from below is how you go higher |
| Apex hang | In | Gravity is 55% at the top of a jump |
| Fast fall | In | Gravity is about 40% stronger on the way down |
| Snappy acceleration | In | As strikes: full speed at once. There is no walking to speed up |
| Air control | No | A ball that steers in the air would not need its partner, and that is the whole game |
| Momentum preservation | In | Speed already going the right way is added to the next launch |
| Movement tech | In | Six special moves on the same four buttons: stomp, skip, wall kick, drive, twin leap and whirl. Pause menu > Moves |
| Animation cancelling | In | A launch, a jump or a strike cuts whatever the ball was doing, except a strike already on its way |

## Forgiveness

| Item | | |
|---|---|---|
| Corner correction | In | A launched ball that only grazes an edge slips past |
| Ledge forgiveness | In | Just under the edge still gets you up |
| Input buffering | In | 0.15 s, and presses during a hitstop always count |
| Aim assist | In | A launch within 6° of an enemy turns to hit it, and the aiming line already shows it |
| Bullet magnetism | No | Contradicts aim assist and predictability: a shot that curves in flight makes the aiming line a lie. Aim assist is the better of the two here |
| Generous hitboxes | In | A launched ball hits 30% further out than it looks |
| Small hurtbox | In | A resting ball can be hit on 78% of its size |
| Mercy i-frames | In | 1.2 s |
| Fast respawn | In | 0.9 s, and a lost fight starts again at the wave you reached |

## Impact

| Item | | |
|---|---|---|
| Hitstop | In | 0.05 to 0.15 s by weight |
| Impact frame | In | On clashes that hit, perfect parries and last kills only |
| Screen shake | In | By the size of the hit |
| Camera kick | In | In the direction of the hit |
| Knockback | In | |
| Hit flash | In | |
| Hit reaction | In | Enemies flinch along the hit |
| Stagger | In | Heavy hits, clashes, parries |
| Kill confirm | In | Own sound and effect |
| Overkill | In | More debris, bigger burst |
| Finisher slow motion | In | On the last kill of a fight |
| Haptics | In | Controllers |

## Combat depth

| Item | | |
|---|---|---|
| Parry | In | A ball launched just as the attack arrives sends it back |
| Perfect dodge | No | Same moment and same purpose as the parry, but it would need its own button. The parry is better because it uses the launch |
| Cancel windows | In | An early second strike waits for the first to land and becomes the next beat of the rally, and a well-timed jump turns a landing or a wall hit into a move |
| Weapon swapping | No | There are no weapons. Alternating the balls is the same idea, and it pays off through the rally |
| Alt fire | No | Would add buttons. The clash is the second use of the strike |
| Environmental kills | In | Spikes in the arena, and pits |
| Self-damage tech | No | Health is a few pips a ball, too little to spend on tricks. Leaving a ball exposed is already the price of a strong launch |
| Juggling | In | Enemies in the air fly further and take a little more |
| Weak points | In | Different on each enemy |
| Risk/reward mechanic | In | The striker is exposed after its strike, and a parry gives health back |
| Style meter | In | Repeating a trick is worth less each time |
| Systemic interactions | Slice | Needs terrain with rules of its own, such as bouncy, sticky or electric surfaces |

## Enemies and encounters

| Item | | |
|---|---|---|
| Telegraphing | In | About 0.5 s on hard, 0.65 s on normal, 0.85 s on gentle, and longer still with an assist |
| Readable silhouettes | In | Five shapes |
| Enemy roles | In | Ram rushes, spitter shoots, shell is armoured, wisp evades |
| Attack tokens | In | One at a time on gentle and normal, two on hard and in the last waves on normal |
| Off-screen indicators | In | For enemies and for a ball out of view |
| Encounter waves | In | |
| Lock-in arena | In | |
| Elite variants | Slice | First the plain enemies need your verdict |
| Boss phases | Slice | A boss is a set piece of its own |
| Intensity pacing | In | A short rest between waves; a full rhythm comes with levels |
| Flanking AI | In | |

## Camera

| Item | | |
|---|---|---|
| Look-ahead | In | |
| Camera damping | In | |
| Dead zone | In | |
| Dynamic zoom | In | |
| FOV kick | In | In 2D this is a small zoom, so it is part of the dynamic zoom |
| Boss framing | Slice | Comes with the boss; the camera already frames threats |

## Animation

| Item | | |
|---|---|---|
| Easing | In | |
| Anticipation | In | On enemies. Not on the balls, because controls must answer at once |
| Follow-through | In | |
| Squash and stretch | In | |
| Secondary motion | In | As rubber wobble; there is no cloth or hair |
| Smear frames | In | On fast launches |
| Procedural lean | No | A ball has no body to lean. It rolls and stretches instead |
| Inverse kinematics | No | Nothing in the game has arms or legs that must reach something |
| Ragdoll | In | As pieces that tumble and settle |
| Idle animation | In | Breathing, blinking, looking around |

## Visual effects

| Item | | |
|---|---|---|
| Particles | In | |
| Muzzle flash and tracers | In | On the spitter's shots |
| Shell ejection | No | No guns |
| Persistent decals | In | Scuffs and scorch marks |
| Destructibles | In | Crates |
| Afterimages and trails | In | |
| Time effects | In | Slow motion, and the freeze: stop time, give both balls their orders, let it go on |
| Parallax | In | Plain shapes; the painted layers come with the slice |
| Dynamic lighting | In | Soft glows only, because of your laptop's graphics chip |
| Post-processing | In | Vignette and impact frame. No bloom pass: too heavy for the 60 fps target on that chip |

## Sound and music

| Item | | |
|---|---|---|
| Layered SFX | In | Real recordings only |
| Pitch variation | In | |
| Rising pitch | In | With the rally |
| Audio telegraphs | In | One warning sound per enemy |
| Adaptive music | In | Calm and intense recordings that cross over |
| Stingers | In | |
| Ducking | In | |
| Low health audio | In | |
| Spatial audio | In | |
| Ambience | In | |

## Interface and readability

| Item | | |
|---|---|---|
| Visual hierarchy | In | |
| Color language | In | `src/palette.ts` |
| Minimal HUD | In | |
| Diegetic UI | In | Health, spent strikes and the parry window are shown on the balls |
| Damage numbers | In | |
| Ghost health bar | In | |
| Cooldown feedback | In | A flash and a sound when a strike is back |
| Ghost preview | In | The aiming lines |
| Death recap | In | "Ink was hit by a ram" |

## Rewards and progression

| Item | | |
|---|---|---|
| Item synergies | Later | Only a roguelite would have items |
| Meaningful choices | Later | Same |
| Build variety | Later | Same |
| Variable rewards | Later | Same |
| Pity system | Later | Same |
| Chest juice | Later | Same |
| Unlocks | Later | Any structure can use them |
| Meta progression | Later | Same |

## Level design and pacing

| Item | | |
|---|---|---|
| Greybox testing | In | This is it |
| Flow | In | The room can be crossed in about ten seconds without stopping |
| Verticality | In | |
| Loops and shortcuts | Slice | |
| Landmarks | Slice | |
| Secrets | Slice | |
| Set pieces | Slice | |
| Breathing room | In | Calm stretches between the stations |
| Teaching through design | In | One idea per station, safe first; prompts only name the buttons |

## Replayability

| Item | | |
|---|---|---|
| Procedural generation | Later | Contradicts teaching through hand-made layout, which the brief asks for. Worth it only for a roguelite |
| Daily seed | Later | Needs procedural levels |
| Difficulty modes | In | Gentle, normal and hard. They change how much time and room for mistakes there is, not the rules |
| Challenge modifiers | Slice | |
| Speedrun timer and ghost | Slice | The simulation is exactly repeatable, so ghosts will be cheap |
| Leaderboards | Later | Needs a server |

## Comfort and performance

| Item | | |
|---|---|---|
| Stable frame rate | In | |
| Low input latency | In | A press acts in the next 1/120 s step |
| Interpolation | In | |
| Rebindable controls | In | |
| Effect sliders | In | Shake and flashing. There is no blood |
| Colorblind support | In | Every colour also has its own shape, and high contrast is a setting |
| Volume sliders | In | |
| Instant pause and resume | In | |
