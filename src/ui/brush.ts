// The menu's drawings: brush strokes, brush squares, torn edges and paper grain. They are worked out once,
// while the game loads, and handed to the stylesheet as pictures, so showing them costs no more than any image.

export type P = [number, number]
export type Dice = () => number
export const dice = (seed: number): Dice => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const INK = '#17141f', CHALK = '#fffaf0', RED = '#a52c14'
const f = (v: number): string => String(Math.round(v * 10) / 10)
const shape = (pts: P[]): string => `M${pts.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}Z`

/** Slowly changing -1..1 along 0..1, the unsteadiness of a hand. */
function drift(r: Dice, waves: number): (t: number) => number {
  const v = Array.from({ length: waves + 2 }, () => r() * 2 - 1)
  return (t) => {
    const x = Math.min(0.9999, Math.max(0, t)) * waves, i = Math.floor(x), u = x - i
    return v[i]! + (v[i + 1]! - v[i]!) * u * u * (3 - 2 * u)
  }
}

/** A smooth way through the points. */
export function along(pts: P[], n: number): P[] {
  const at = (i: number): P => pts[Math.min(pts.length - 1, Math.max(0, i))]!, out: P[] = []
  for (let k = 0; k <= n; k++) {
    const x = (k / n) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), u = x - i, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2)
    const on = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u)
    out.push([on(0), on(1)])
  }
  return out
}

interface Stroke { w: number; from?: number; to?: number; dry?: number; n?: number }
/** One brush stroke as a filled outline: it swells, tapers, and where the brush runs dry the paper shows through (holes, by the even-odd rule). */
export function stroke(r: Dice, pts: P[], { w, from = 0.35, to = 0.12, dry = 0.4, n = 60 }: Stroke): string {
  const mid = along(pts, n), press = drift(r, 5), edge = [drift(r, 26), drift(r, 26)], left: P[] = [], right: P[] = [], normal: P[] = [], half: number[] = []
  mid.forEach((p, i) => {
    const a = mid[Math.max(0, i - 1)]!, b = mid[Math.min(n, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = i / n
    const h = (w / 2) * Math.min(1, from + t * 6, to + (1 - t) * 3.2) * (1 + 0.24 * press(t)), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l
    const e0 = h + edge[0]!(t) * w * 0.07, e1 = h + edge[1]!(t) * w * 0.07
    normal.push([nx, ny])
    half.push(h)
    left.push([p[0] + nx * e0, p[1] + ny * e0])
    right.push([p[0] - nx * e1, p[1] - ny * e1])
  })
  let d = shape([...left, ...right.reverse()])
  for (let k = 0; k < dry * 14; k++) {
    // hairs that have run out, more of them towards the end
    const s = Math.floor(n * (0.25 + 0.6 * Math.sqrt(r()))), len = Math.floor(n * (0.08 + 0.2 * r())), off = r() * 1.5 - 0.75, thin = 0.03 + 0.05 * r(), up: P[] = [], low: P[] = []
    for (let i = s; i <= Math.min(n - 1, s + len); i++) {
      const o = half[i]! * off, q = half[i]! * thin * Math.sin(Math.PI * Math.min(1, (i - s) / len)) + 0.05, p = mid[i]!, m = normal[i]!
      up.push([p[0] + m[0] * (o + q), p[1] + m[1] * (o + q)])
      low.push([p[0] + m[0] * (o - q), p[1] + m[1] * (o - q)])
    }
    if (up.length > 2) d += shape([...up, ...low.reverse()])
  }
  return d
}

/** A point on something between a circle (2) and a square (large). */
const squarish = (a: number, by: number): P => {
  const c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.abs(c) ** by + Math.abs(s) ** by, -1 / by)
  return [c * k, s * k]
}

/** A patch painted with a wide brush: uneven sides, hairs sticking out where the brush left. */
function patch(r: Dice, w: number, h: number, by: number): string {
  const n = 60, wob = drift(r, 11), rough = drift(r, 34), m = 5, pts: P[] = []
  for (let i = 0; i < n; i++) {
    const [x, y] = squarish((i / n) * Math.PI * 2, by), e = 1 + 0.035 * wob(i / n) + 0.02 * rough(i / n)
    pts.push([w / 2 + x * e * (w / 2 - m), h / 2 + y * e * (h / 2 - m)])
  }
  let d = shape(pts)
  for (let i = 0; i < 5; i++) {
    const y = h * (0.2 + 0.6 * ((i + r() * 0.7) / 5)), x = w - m - 4 - r() * 6, l = 3 + r() * 5
    d += shape([[x - 9 - r() * 14, y], [x + l * 0.5, y - 0.8 - r()], [x + l, y], [x + l * 0.4, y + 0.6]])
  }
  return d
}

/** Once round and a little further, as people circle a word. */
function loop(r: Dice, w: number, h: number, thick: number): string {
  const pts: P[] = [], n = 17
  for (let i = 0; i <= n; i++) {
    const t = i / n, [x, y] = squarish(-2.2 + t * 1.13 * Math.PI * 2, 2.6), k = 0.93 + 0.07 * t + (r() - 0.5) * 0.03
    pts.push([w / 2 + x * k * (w / 2 - thick), h / 2 + y * k * (h / 2 - thick)])
  }
  return stroke(r, pts, { w: thick, dry: 0.5, n: 110 })
}

/** Four strokes that run past each other a little at the corners. Each on its own, or the even-odd rule would cut out where they cross. */
function frame(r: Dice, w: number, h: number, thick: number): string {
  const j = () => (r() - 0.5) * 3, o = () => 1 + r() * 3, m = 6
  const side = (a: P, b: P) => path(stroke(r, [a, [(a[0] + b[0]) / 2 + j() * 0.5, (a[1] + b[1]) / 2 + j() * 0.5], b], { w: thick, from: 0.6, to: 0.3, dry: 0.1, n: 24 }))
  return side([m - o(), m + j()], [w - m + o(), m + j()]) + side([w - m, m - o()], [w - m, h - m + o()]) + side([w - m + o(), h - m + j()], [m - o(), h - m]) + side([m, h - m + o()], [m, m - o()])
}

export const path = (d: string, fill = INK, a = 1): string => `<path d='${d}' fill='${fill}' fill-rule='evenodd'${a < 1 ? ` opacity='${a}'` : ''}/>`
/** Only # has to be written differently inside url(); escaping everything would triple every space of these long paths. */
export const picture = (w: number, h: number, body: string, stretch = true): string =>
  `url("data:image/svg+xml,${`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'${stretch ? " preserveAspectRatio='none'" : ''}>${body}</svg>`.replaceAll('#', '%23')}")`
/** Three drawings of the same thing side by side. The stylesheet shows them in turn, and the line lives. */
const boil = (w: number, h: number, draw: (r: Dice) => string, seed: number): string =>
  picture(w * 3, h, [0, 1, 2].map((i) => `<g transform='translate(${i * w})'>${path(draw(dice(seed + i * 97)))}</g>`).join(''))

/** The two balls as in the game (also in balls.svg for the loading screen), on a 100 by 100 sheet: Ink wet and black with chalk lights, Chalk white and shaded by hatching. Each looks at the other. */
export function ball(ink: boolean, eyes = true): string {
  const r = dice(ink ? 5 : 8), R = 42, c = 50, look = ink ? 1 : -1
  const at = (a: number, k: number): P => [c + Math.cos(a) * R * k, c + Math.sin(a) * R * k]
  const lump = drift(r, 7), body = shape(Array.from({ length: 48 }, (_, i) => at((i / 48) * Math.PI * 2, 1 + 0.018 * lump(i / 48))))
  const arc = (k: number, a0: number, a1: number, w: number, dry = 0.6): string => {
    const n = Math.ceil((a1 - a0) / 0.3)
    return stroke(r, Array.from({ length: n + 1 }, (_, i) => at(a0 + (a1 - a0) * (i / n), k)), { w, dry, n: n * 4 })
  }
  const oval = (x: number, w: number, h: number): string => shape(Array.from({ length: 16 }, (_, i): P => { const a = (i / 16) * Math.PI * 2; return [x + Math.cos(a) * w, 47 + Math.sin(a) * h] }))
  const x1 = c + look * 4, x2 = c + look * 23
  if (ink) {
    return path(body) + path(arc(0.78, -2.75, -1.55, 5), CHALK) + path(arc(0.6, -2.5, -1.95, 2.6), CHALK, 0.8) + path(arc(0.82, 0.35, 1.5, 2.4), CHALK, 0.45)
      + (eyes ? path(oval(x1, 6, 9.6) + oval(x2, 5.2, 8.8), CHALK) + path(oval(x1 + 2, 2.8, 4.8) + oval(x2 + 1.7, 2.5, 4.4)) : '')
  }
  let hatch = ''
  for (let i = 0; i < 9; i++) {
    // short strokes along the shaded side, longest in the middle, bent with the round of the ball
    const a = 0.02 + i * 0.19, l = 0.34 * Math.sin(((i + 1.2) / 10.4) * Math.PI) + 0.08
    hatch += stroke(r, [at(a, 0.95), at(a - 0.1, 0.95 - l / 2), at(a - 0.24, 0.95 - l)], { w: 2.2, from: 1, to: 0, dry: 0, n: 10 })
  }
  return path(body, CHALK) + path(hatch, INK, 0.75) + path(arc(1, -2.4, 4.05, 4.4, 0.3)) + (eyes ? path(oval(x1, 4.6, 8.2) + oval(x2, 4.1, 7.6)) + path(oval(x1 - 1.2, 1.5, 2.3) + oval(x2 - 1.1, 1.4, 2.2), CHALK) : '')
}

/** One of the beasts from the margins, in red crayon: a snail with a temper. Two passes, the way crayon is laid on. */
function snail(): string {
  const r = dice(19)
  const lay = (pts: P[], w: number): string => [0, 1].map((k) => path(stroke(r, pts.map(([x, y]): P => [x + (r() - 0.5) * 1.6, y + (r() - 0.5) * 1.6]), { w: w * (1 - k * 0.25), from: 0.6, to: 0.35, dry: 0.9, n: pts.length * 6 }), RED, 0.85)).join('')
  const spiral = Array.from({ length: 30 }, (_, i): P => { const t = i / 29, a = 1.1 + t * Math.PI * 5.2, k = 31 * (1 - t) ** 0.8 + 1.5; return [58 + Math.cos(a) * k, 46 + Math.sin(a) * k * 0.94] })
  return lay(spiral, 4.4)
    + lay([[4, 82], [22, 79], [50, 81], [84, 79], [101, 70], [105, 54], [114, 47], [123, 54], [120, 66], [108, 80], [88, 87], [50, 88], [16, 86]], 3.6)
    + lay([[110, 48], [108, 36], [102, 25]], 2.8) + lay([[117, 47], [120, 34], [128, 24]], 2.8)
    + path([[101, 23], [129, 22]].map(([x, y]) => shape(Array.from({ length: 14 }, (_, i): P => { const a = (i / 14) * Math.PI * 2; return [x! + Math.cos(a) * 4, y! + Math.sin(a) * 4.4] }))).join(''))
    + path(stroke(r, [[111, 63], [116, 61.5], [121, 63.5]], { w: 2.4, dry: 0, n: 10 })) // the mouth of someone who was here first
}

/** A torn sheet as a polygon(): along each side in percent, the depth of the tear in pixels, so it fits any size. */
function torn(r: Dice, deep: number): string {
  const n = 46, big = [drift(r, 9), drift(r, 9), drift(r, 9), drift(r, 9)], pts: string[] = []
  const d = (k: number, t: number) => `${f(deep * (0.5 + 0.36 * big[k]!(t)) + deep * 0.34 * r())}px`, far = (v: string) => `calc(100% - ${v})`, pc = (i: number) => `${f((i / n) * 100)}%`
  for (let i = 0; i <= n; i++) pts.push(`${pc(i)} ${d(0, i / n)}`)
  for (let i = 1; i < n; i++) pts.push(`${far(d(1, i / n))} ${pc(i)}`)
  for (let i = n; i >= 0; i--) pts.push(`${pc(i)} ${far(d(2, i / n))}`)
  for (let i = n - 1; i > 0; i--) pts.push(`${d(3, i / n)} ${pc(i)}`)
  return `polygon(${pts.join(',')})`
}

/** Fibres and specks in ink and chalk on nothing, to lie over any paper colour. Repeats without a seam. */
function grain(): string {
  const S = 192, r = dice(3), c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!, img = g.createImageData(S, S), px = new Uint32Array(img.data.buffer)
  for (let i = 0; i < S * S; i++) {
    const v = r() + r() - 1
    px[i] = v > 0 ? 0xf0faff | (v * 34) << 24 : 0x1f1417 | (v * -26) << 24 // alpha, blue, green, red
  }
  g.putImageData(img, 0, 0)
  g.lineCap = 'round'
  for (let i = 0; i < 150; i++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI, l = 4 + r() * 13, b = (r() - 0.5) * 8, ux = Math.cos(a) * l, uy = Math.sin(a) * l
    g.strokeStyle = r() < 0.55 ? `rgb(255 250 240 / ${0.06 + r() * 0.13})` : `rgb(23 20 31 / ${0.03 + r() * 0.07})`
    g.lineWidth = 0.6 + r() * 0.7
    // drawn again on the other side wherever it leaves the tile
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      g.beginPath()
      g.moveTo(x + ox, y + oy)
      g.quadraticCurveTo(x + ox + ux / 2 + b, y + oy + uy / 2, x + ox + ux, y + oy + uy)
      g.stroke()
    }
  }
  return `url(${c.toDataURL()})`
}

let done = false
/** Puts every picture where the stylesheet looks for it, as --name. */
export function prepare(): void {
  if (done) return
  done = true
  const line = (w: number, h: number, thick: number, more: Partial<Stroke> = {}) => (r: Dice) => stroke(r, [[4, h * 0.56], [w * 0.3, h * 0.42], [w * 0.66, h * 0.56], [w - 4, h * 0.42]], { w: thick, ...more })
  const set: Record<string, string> = {
    grain: grain(),
    'torn-a': torn(dice(11), 11), 'torn-b': torn(dice(12), 11), scrap: torn(dice(13), 4),
    // what is chosen: a word is circled, a row is underlined on a swipe of chalk
    loop: boil(220, 70, (r) => loop(r, 220, 70, 6), 21),
    'loop-key': boil(110, 72, (r) => loop(r, 110, 72, 6), 31),
    under: boil(400, 16, line(400, 16, 7), 41),
    swipe: picture(400, 60, path(stroke(dice(51), [[14, 32], [130, 28], [270, 32], [384, 29]], { w: 50, from: 0.9, to: 0.82, dry: 1.4, n: 90 }), CHALK)),
    // keys: square for the keyboard, round for the controller
    'key-ink': picture(100, 56, path(patch(dice(61), 100, 56, 7))),
    'pad-ink': picture(100, 56, path(patch(dice(62), 100, 56, 2.5))),
    'key-chalk': picture(100, 56, path(patch(dice(63), 100, 56, 7), CHALK)),
    'pad-chalk': picture(100, 56, path(patch(dice(64), 100, 56, 2.5), CHALK)),
    'key-line': picture(100, 56, frame(dice(65), 100, 56, 3)),
    'pad-line': picture(100, 56, path(loop(dice(66), 100, 56, 3.6))),
    rail: picture(200, 20, path(line(200, 20, 2.8, { dry: 0 })(dice(71)))),
    fill: picture(200, 20, path(line(200, 20, 11, { from: 0.7, to: 0.9, dry: 0.5 })(dice(72)))),
    knob: picture(100, 100, ball(false, false)),
    box: picture(60, 60, frame(dice(81), 60, 60, 4.6)),
    tick: picture(80, 80, path(stroke(dice(82), [[10, 40], [21, 50], [31, 66], [45, 40], [74, 6]], { w: 14, from: 0.5, to: 0.1, dry: 0.4 }))),
    button: picture(240, 56, frame(dice(83), 240, 56, 3.6)),
    arrow: picture(80, 60, path(stroke(dice(84), [[74, 31], [48, 27], [10, 31]], { w: 8, to: 0.4 })) + path(stroke(dice(85), [[34, 8], [20, 20], [8, 31], [20, 41], [36, 53]], { w: 8, to: 0.3 }))),
    'rule-v': picture(12, 300, path(stroke(dice(86), [[6, 4], [7, 100], [5, 200], [6, 296]], { w: 3, dry: 0 }))),
    'rule-h': picture(600, 12, path(stroke(dice(87), [[4, 6], [200, 7], [400, 5], [596, 6]], { w: 3, dry: 0 }))),
    snail: picture(140, 94, snail()),
    'ball-ink': picture(100, 100, ball(true)), 'ball-chalk': picture(100, 100, ball(false)),
  }
  for (const k in set) document.documentElement.style.setProperty(`--${k}`, set[k]!)
}
