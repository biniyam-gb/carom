# Carom: the brief

What was asked for, 2026-12-28. Later messages are at the end and win over earlier text.

Carom is a 2D side-view action platformer for the browser where the player controls two balls at once. Neither ball can walk or steer on its own: each one moves the other by hitting it. The same action drives travel, attack and defense, so getting better at movement also makes you better at combat. Energetic, somewhat fast paced, challenging but fun, low skill floor, high skill ceiling, every win feels earned.

**Pillars.** One mechanic, explored deeply (new uses for the two balls before new buttons). Always readable (the player can tell what happened and why). Fair challenge (failure comes from the player's choices, retrying is quick).

**Core mechanic.** Each ball has its own pair of buttons: jump, and strike (seek out the partner and hit it, launching it). A launched ball is a projectile: it damages enemies it hits, and a well-timed launch parries attacks. The two are equals, told apart by colour (one blackish, one white). Each pair of buttons stays with its ball, even when the balls swap sides.

**Movement.** Rules undecided. Momentum-based, precise, predictable, so a good shot can be repeated on purpose. Prototype a few approaches as debug toggles to compare: what sets the launch direction (collision angle?), what limits repeated strikes and refills them, can both act together (yes: striking at the same moment does double damage to whoever is in the middle).

**Combat.** Attacking is setting up a good launch: better angles, more speed and longer chains pay off more. Defending is parrying with a launched ball and keeping a vulnerable one out of harm's way. Skilled players keep a rally going, alternating between the balls as they move through a fight. Health and damage rules are ours to propose.

**Enemies.** Each teaches a different use of the launch or parry, with clearly telegraphed attacks. Variety from behaviour, not health: grounded, airborne, ranged, armoured, evasive. Introduced one at a time, then mixed.

**Levels.** Around what two balls can do together: gaps, heights, walls to bounce off, tight passages, open arenas. Teach through layout, not text: safe introduction, test under pressure, combine. Alternate platforming and combat, generous checkpoints, optional challenges.

**Progression.** Smarter combinations, not inflated stats. Reward mastery (style scoring, hidden routes). Long-term structure undecided: propose options once the core is proven.

**Game feel and camera.** Instant controls that forgive near misses: input buffering, generous hitboxes, no accidental actions. Every impact sold with hitstop, shake, squash and stretch, trails, enemy reactions. The camera keeps both balls and nearby threats in view without sudden jumps.

**Art and audio.** Colourful, cohesive, rich, layered parallax, expressive animation. Balls and threats stand out from terrain and background; effects never hide them. Sounds punchy and tactile with natural variation; music builds with intensity. Properly licensed assets.

**Interface and accessibility.** Minimal HUD. Button prompts as each idea is introduced. Pause menu with controls, rebinding and volume. Sliders for shake and flashing, assists such as game speed.

**How to work.** Start with a greybox test room: both balls, something to hit, something to parry, a debug menu with tuning sliders. **Stop for feedback before building levels or art.** Then a vertical slice (a short stretch at final quality) and stop again. Stable 60 FPS. Ask when a decision changes how the game plays; report what is untested.

**Also:** as polished as possible, and every item of the long feature list that applies (see CHECKLIST.md for all of them; for those that do not apply say why, and where two contradict pick the better one).

**Said later, and firm:**
- Jump and launch must not be holdable. One click, one effect.
- All sounds must be real recordings. Nothing generated or synthesised.
- The balls can have a rubbery texture rather than look solid.

**After playing it, 2026-12-28 evening:** a bit too difficult; add a freeze like in FTL; make play more interesting without changing the core, perhaps combos that lead to unique movements. "Not bad so far."

**2026-12-29:**
- Difficulty is right now, but it feels like luck, not skill: the player cannot predict where a ball goes or how it bounces, mashes, and has no sense of ownership of what they achieve. (Measured and confirmed; led to the rebuilt rules in DESIGN.md.)
- The environment and feel should be like Hollow Knight: get as close as possible by hill climbing against reference pictures, then build on it. Less fast paced, more deliberate. (The pictures the client meant did not arrive; official store screenshots are used.)
- Levels feel random. They need a story that spans them and a central sense of purpose. (STORY.md)
- Sounds should be deeply rewarding, so good that they pull the player back, but the best ones only at critical moments such as a parry or a critical hit.
- Enemies should be unique, purposeful and real: for example a large one with long legs that becomes disoriented when hit on the legs. (BESTIARY.md)
