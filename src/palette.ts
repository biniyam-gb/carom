// Ink, chalk and red crayon on coloured paper (see ART.md). One colour, one meaning, and every
// meaning also has its own shape or motion, so nothing depends on colour alone.

export const C = {
  // the two balls, and everything that belongs to them: their keys, trails, aiming lines, marks
  ink: 0x17141f, inkLight: 0x4b4658, inkRim: 0xfbf5e6,
  chalk: 0xfffaf0, chalkShade: 0xd8cdb8, chalkRim: 0x17141f,
  inkAccent: 0x17141f, chalkAccent: 0xfffaf0,

  danger: 0xf0301c, // this hurts you now (also: jagged)
  enemy: 0xb9391f, enemyDark: 0x6e1d12, // the beasts, in red crayon
  warn: 0xffc21a, // an attack is about to come (also: a closing ring and "!")
  weak: 0xffd84a, // hit here for more (also: a pulsing cross)
  parry: 0x2a4fe0, // parried, now on your side (also: a double ring)
  good: 0x1c9a70, // health, checkpoints, a ball getting up
  armor: 0x6d6a72, // hits bounce off (also: plates)

  // paper: middle tones between the black and the white ball, never reddish
  paperSand: 0xcfa76a, paperSage: 0x9db07c, paperTeal: 0x6fa8a2, paperPeriwinkle: 0x8c98cc, paperMustard: 0xd6a846, paperLilac: 0xa99bbd,

  // kept for parts that still ask for them by name
  sky: 0xcfa76a, skyLow: 0xdcb87e, far: 0xb8925a, mid: 0x9c7a49,
  ground: 0x8a6b42, groundTop: 0xfffaf0, groundEdge: 0x17141f, ledge: 0x7a5d39, gate: 0x4b4658, crate: 0xa67c4a, hazard: 0xf0301c,
  paper: 0xfffaf0, text: 0x17141f,
} as const
