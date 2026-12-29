# Art direction: light in the deep

The client wants the environment and feel of **Hollow Knight**, as close as we can get, and then something of our own built on top. Reference pictures (official store screenshots, for study only): `~/.cache/carom/ref/hk*.jpg`, overview `sheet.png`. **Never copy its characters, objects, symbols, fonts or interface shapes.** Copy how it *works*: value, depth, light, mood, restraint.

Earlier looks that were turned down: flat vector ("generic mobile game", "too corporate") and before that grey boxes. The sketchbook on bright paper is dropped as a setting, but its hand is kept: everything is still drawn with ink lines that swell and taper (`src/gfx/brush.ts`), and the two heroes are still Ink and Chalk.

## Why the references work

1. **Value first.** Most of the frame is dark. Median brightness 0.05 to 0.29, a fifth to a half of the picture almost black. Pure white is rare and belongs to the hero and to light.
2. **A pool of light.** Behind the play area hangs glowing mist, two to five times brighter than the edges of the frame. It silhouettes everything that matters.
3. **A black frame.** The nearest layer is out-of-focus black shapes at the edges: chains, roots, rails, broken arches. They give depth and focus the eye.
4. **One hue per place**, with one small accent (lamps, eyes). Three quarters or more of all colour lies within one narrow band.
5. **Depth by haze.** Four to six layers. The further away, the paler, softer, blurrier and closer to the mist colour. Only the play layer is sharp and high in contrast.
6. **Terrain is nearly black with a lit rim.** Its top edge catches light and has carved, organic detail (cobbles, coils, leaves); its inside fades to black within a body length. Nothing is a plain box.
7. **Ornament with a culture behind it.** Railings, lamps, arches and signs share a vocabulary of curves. The place was made by someone. Ours: **bells, ropes, wheels, counterweights, tuning forks, organ pipes, rings**; lines curve like sound waves.
8. **Quiet life.** Drifting motes, slow mist, dripping water, swaying ropes, a far lamp flickering. Slow, sparse, never busy.
9. **Simple, bold characters.** A pale face, large dark eyes, a clear silhouette, thick even contour, two or three tones. Readable at thumb size.
10. **Restraint in effects.** One white crescent, a few sparks, a freeze. Not fireworks.

## Ours

- **Ink** is a black rubber ball with a thin pale rim and white eyes: it reads against the glowing mist. **Chalk** is a white ball with a dark contour and black eyes: it reads against dark stone. Always check both against both.
- **Sound is visible.** Where the Hush lies, everything is still: no motes, no sway, colours nearly grey. A strike sends a thin ring of light through the air that briefly wakes what it touches: motes stir, a rope sways, colour returns for a second. After a bell has rung the place keeps its colour and movement. This is our own signature, on top of everything borrowed.
- **The hushed**: people of Vesper, small masked figures in the clothes of their trade, pale faces with dark empty eyes, thin black limbs. Beaten, their eyes light up for a moment before they lie down to sleep. No blood.
- Accent colours keep their meaning: warm amber for a warning, hot red-orange for what hurts, clear blue-white for a parry, soft gold for bells and rest places. Each also has a shape.

## The places

See STORY.md. The first is **the Well**: deep blue, wet stone, coils of rope, broken buckets and wheels, chains going up into the dark, far shafts of pale light, water at the bottom.

## Hill climbing

Every round: take the same views, put them beside the closest reference at the same size, run `python3 ~/.cache/carom/ref/score.py picture.png`, write down the three largest differences, fix the largest, repeat. The score only catches mood; judge drawing, composition and clarity by eye, zoomed in as well. Aim for a distance under 0.5 *and* for a picture you would hang up. Keep every round's picture (`round01.png`, ...) so progress can be seen, and stop only when three rounds in a row bring nothing.

## Lettering

Quiet and old. Titles of places in wide-spaced small capitals of an old serif, text in the same family; no hand lettering, no outlines, no panels. Pick an OFL font from Fontsource with that character (for example Cormorant, IM Fell, Cinzel), latest version. The interface is small, thin and white, in the corners, and fades out when not needed.

## Making it run

60 fps in Firefox on an Intel HD 520 at 1080p. Bake layers, blur, mist and light into textures at load; blur by drawing small and scaling up, never in a shader. At most about six full-screen layers of overdraw. Motes and mist are a handful of sprites.
