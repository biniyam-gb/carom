# Carom

A 2D action platformer for the browser where you play two balls at once, and neither can move without the other. One strikes its partner and sends it flying. That is how you travel, how you attack and how you defend.

![Ink and Chalk strike the great bell together, and the sound spreads through the hall as light](docs/screenshots/bell.jpg)

The city of Vesper lived by its great bell, until someone asked it to stop. **Ink** and **Chalk** are the two halves of its broken clapper, thrown to the bottom of a well. When one strikes the other it makes a sound, the first in a hundred years.

## Screenshots

| | |
|---|---|
| ![Ink about to strike Chalk towards a creature turning a big wooden wheel](docs/screenshots/wheel.jpg) | ![Chalk hits a carrier in a burst of light](docs/screenshots/halls.jpg) |
| The one at the wheel holds the gate shut | A hit in the silt halls |
| ![Ink in the air between hanging ledges while a winged listener sleeps upside down](docs/screenshots/gallery.jpg) | ![Time stopped in mid jump, with lines showing where each ball would fly](docs/screenshots/freeze.jpg) |
| The gallery, where the listeners sleep | Stop time and see where each strike would lead |
| ![The two balls beside a small lamp while Old Wick speaks](docs/screenshots/wick.jpg) | ![A fight on yellow paper, with an enemy bursting into ink](docs/screenshots/room.jpg) |
| Someone still remembers sound | The test room, drawn in ink and chalk on paper |

## What is in it

- **Two balls, four buttons.** Each ball can jump and strike. A struck ball flies off, bounces, and hits whatever is in its way.
- **Lines that show where a strike will send each ball** before you press.
- **Striking with both at the same moment** does double damage to whoever is in the middle.
- **Parrying.** A ball launched just as an attack arrives sends it back.
- **Six special moves** on the same four buttons: stomp, skip, wall kick, drive, twin leap and whirl. The pause menu shows how each one is done.
- **Stopping time** to give both balls their orders and then let go.
- **Creatures that hear you.** They have work to do and go about it until you make a noise. They fetch what you knock away from them, panic, and wake their beaten friends.
- **Healing by lying still** beside each other, once you have landed enough hits.
- Controller support, rebindable controls, three difficulties, and options for game speed, screen shake, flashing and high contrast.

Carom is still being made. The first place, the Well, can be played from its bottom to its bell.

## Play it

You need [Node.js](https://nodejs.org).

```bash
git clone https://github.com/biniyam-gb/carom.git
cd carom
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173. Add `/?room` to it for the test room, with waves of enemies to fight.

## Controls

| Action | Keyboard | Controller |
|---|---|---|
| Ink: jump | D or W | LB |
| Ink: strike Chalk | F or S | LT |
| Chalk: jump | K or Up | RB |
| Chalk: strike Ink | J or Down | RT |
| Stop time | Space | A |
| Try again | R | Back |
| Pause | Esc or P | Start |

All of them can be changed in the pause menu, except that Esc always pauses. The backtick key opens a debug menu with sliders for nearly every number in the game.

## How it is made

TypeScript and WebGL2 on a single canvas, with no game engine. The only packages it uses at run time are fonts. The people, places and effects are drawn by code when the game loads, so there are no image files for them.

All sounds and music come from public domain (CC0) recordings, credited in [public/sounds/CREDITS.md](public/sounds/CREDITS.md).
