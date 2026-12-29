// How many variations of each sound are in public/sounds, as name_1.ogg, name_2.ogg and so on.
// Written by the script that renders the sounds, so nothing is ever asked for that is not there.

export const FILES: Record<string, number> = {
  armor: 3,
  bounce: 5,
  bounce_hot: 3,
  clash: 1,
  deflect: 3,
  denied: 2,
  hit: 4,
  hit_big: 3,
  hurt: 3,
  jump: 3,
  kill: 4,
  land: 3,
  land_hard: 2,
  launch: 4,
  launch_hot: 3,
  launch_low: 2,
  music_calm: 1,
  music_fight: 1,
  parry_perfect: 2,
  strike: 3,
}
