// Draws on the one canvas with WebGL2. Shapes are collected into a list and sent to the graphics card
// together, so a whole frame is a handful of draw calls however many shapes it has.

import type { Painter, Sprite, TextStyle, View } from './api.ts'
import { ATLAS_H, ATLAS_W, Glyphs, type FontName } from './glyphs.ts'
import type { MeshData } from './mesh.ts'
import {
  ARC, BOX, ELLIPSE, GLOW, GLYPH, LINE, PAPER_FS, PAPER_VS, POLY, RING, SHAPE_FS, SHAPE_VS, SHEET_FS, SHEET_VS, SPRITE,
} from './shaders.ts'

const SCREEN_H = 900
const FLOATS = 14 // per shape
const MOST = 4096 // shapes in one go; more simply takes another go

export interface Mesh { readonly id: number }

export interface MeshLook {
  /** 1 moves with the world, 0 stands still. Zooming follows the same share. */
  depth?: number
  x?: number; y?: number // moves the mesh, in its own units
  refY?: number // the height at which a layer with depth < 1 lines up with the world
  tint?: number; tintA?: number // multiply the colours and the alpha of the drawings
  time?: number // for plants that sway
}

/** The painter as the scene knows it: with paper and ready-made meshes on top of the shared drawing calls. */
export interface FullPainter extends Painter {
  begin(view: View): void
  end(): void
  resize(cssW: number, cssH: number, scale: number): void
  /** Resolves once the fonts are in and text can be drawn. */
  readonly ready: Promise<void>
  /** Device pixels per world unit in this frame. */
  readonly px: number
  /** Counts of the last finished frame. */
  readonly stats: { shapes: number; draws: number }
  mesh(data: MeshData): Mesh
  freeMesh(m: Mesh): void
  /** The tiling grain of the paper. Any grey picture; its contrast is evened out here. */
  setGrain(c: HTMLCanvasElement | OffscreenCanvas): void
  /** Paper wherever the mesh is, in the mesh's colours. flat 0..1 turns it into one plain colour. border: how much darker the corners of the view are. */
  drawPaper(m: Mesh, flat?: number, color?: number, border?: number, grain?: number): void
  /** Meshes fade towards one tone, 0 not at all, 1 completely. For places without colour. Stays until changed. */
  grade(tone: number, k: number): void
  /** Drawings from the pages, laid out in one mesh. */
  drawSheet(m: Mesh, look?: MeshLook): void
}

interface LiveMesh extends Mesh { data: MeshData; vao: WebGLVertexArrayObject | null; vb: WebGLBuffer | null; ib: WebGLBuffer | null; n: number }

const NO_LOOK: MeshLook = {}
const PLAIN: TextStyle = {}

export function createPainter(canvas: HTMLCanvasElement): FullPainter {
  const maybe = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  if (!maybe) throw new Error('This game needs WebGL2, which this browser or graphics driver does not offer.')
  const gl: WebGL2RenderingContext = maybe

  const buf = new ArrayBuffer(MOST * FLOATS * 4), F = new Float32Array(buf), U = new Uint32Array(buf)
  let n = 0 // shapes waiting
  let scr = 0 // 256 while drawing in screen space, as it sits in the kind word
  let lost = false, drawing = false
  let shapes = 0, draws = 0
  const stats = { shapes: 0, draws: 0 }

  // Rows of the transform to clip space, w = pixels per unit.
  const wx = new Float32Array(4), wy = new Float32Array(4), sx = new Float32Array(4), sy = new Float32Array(4)
  const lx = new Float32Array(4), ly = new Float32Array(4)
  const view: View = { x: 0, y: 0, zoom: 1, roll: 0, w: 1600, h: 900 }
  let W = canvas.width || 1, H = canvas.height || 1

  const glyphs = new Glyphs()
  const meshes = new Set<LiveMesh>()
  let gradeTone = 0xffffff, gradeK = 0
  const sendGrade = (p: Prog): void => gl.uniform4f(p.u.u_grade!, (gradeTone >> 16) / 255, ((gradeTone >> 8) & 255) / 255, (gradeTone & 255) / 255, gradeK)
  let rough = 0 // how dry the brush is, in the top byte of the kind word
  let grain: Uint8Array | null = null, grainSize = 0, grainTex: WebGLTexture | null = null
  let nextMesh = 1

  interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
  // All pages live in one texture with several layers, so sprites from any of them go in the same draw call.
  const pages: (HTMLCanvasElement | OffscreenCanvas)[] = []
  let pageTex: WebGLTexture | null = null, pagesIn = 0 // how many the card has

  let shape!: Prog, sheet!: Prog, paper!: Prog
  let shapeVao: WebGLVertexArrayObject | null = null, shapeBuf: WebGLBuffer | null = null
  let atlas: WebGLTexture | null = null
  let current: Prog | null = null

  function program(vs: string, fs: string, names: string[]): Prog {
    const p = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n')
      throw new Error(`A shader did not compile: ${gl.getProgramInfoLog(p)}\n${logs}`)
    }
    const u: Prog['u'] = {}
    for (const k of names) u[k] = gl.getUniformLocation(p, k)
    return { p, u }
  }

  function uploadMesh(m: LiveMesh): void {
    m.vao = gl.createVertexArray(); m.vb = gl.createBuffer(); m.ib = gl.createBuffer()
    gl.bindVertexArray(m.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, m.data.verts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.data.index, gl.STATIC_DRAW)
    const stride = m.data.sheet ? 28 : 20
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8)
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 16)
    if (m.data.sheet) { gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 20) }
    gl.bindVertexArray(null)
  }

  /** Everything the graphics card holds. Runs again if the browser takes the card away and gives it back. */
  function setup(): void {
    shape = program(SHAPE_VS, SHAPE_FS, ['u_wx', 'u_wy', 'u_sx', 'u_sy', 'u_atlas', 'u_pages', 'u_grain'])
    gl.useProgram(shape.p)
    gl.uniform1i(shape.u.u_pages!, 2); gl.uniform1i(shape.u.u_grain!, 1)
    pageTex = blank(); pagesIn = 0
    uploadGrain()
    sheet = program(SHEET_VS, SHEET_FS, ['u_wx', 'u_wy', 'u_off', 'u_tint', 'u_pages', 'u_grade'])
    paper = program(PAPER_VS, PAPER_FS, ['u_wx', 'u_wy', 'u_look', 'u_flat', 'u_grain', 'u_grade'])
    // Letters in slot 0, grain in 1, pages in 2. Two kinds of texture may never share a slot.
    gl.useProgram(sheet.p); gl.uniform1i(sheet.u.u_pages!, 2)
    gl.useProgram(paper.p); gl.uniform1i(paper.u.u_grain!, 1)
    shapeVao = gl.createVertexArray(); shapeBuf = gl.createBuffer()
    gl.bindVertexArray(shapeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, shapeBuf)
    gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.STREAM_DRAW)
    const stride = FLOATS * 4
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1) }
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 16)
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 32)
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, stride, 48)
    gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, stride, 52)
    gl.bindVertexArray(null)
    atlas = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, atlas)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, ATLAS_W, ATLAS_H)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    glyphs.dirty.y0 = 0; glyphs.dirty.y1 = ATLAS_H
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.DITHER)
    for (const m of meshes) uploadMesh(m)
    current = null
  }

  /** Something must always be bound, or some drivers complain on every draw. */
  function blank(): WebGLTexture | null {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1, 1, 1)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.activeTexture(gl.TEXTURE0)
    return t
  }

  /** Sends the pages over, all at once and only when some were added, right before they are needed. */
  function uploadPages(): void {
    if (lost || pagesIn === pages.length || !pages.length) return
    let w = 1, h = 1
    for (const c of pages) { w = Math.max(w, c.width); h = Math.max(h, c.height) }
    if (pageTex) gl.deleteTexture(pageTex)
    pageTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, pageTex)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h, pages.length)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    pages.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, c.width, c.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, c))
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
    gl.activeTexture(gl.TEXTURE0)
    pagesIn = pages.length
  }

  function uploadGrain(): void {
    if (lost) return
    const n = grain ? grainSize : 1
    grainTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, grainTex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, grain ?? new Uint8Array([128]))
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.activeTexture(gl.TEXTURE0)
  }

  /** What every program needs to know about this frame. */
  function frameState(): void {
    gl.viewport(0, 0, W, H)
    current = null
    use(paper)
    gl.uniform4fv(paper.u.u_wx!, wx); gl.uniform4fv(paper.u.u_wy!, wy)
    use(shape)
    gl.uniform4fv(shape.u.u_wx!, wx); gl.uniform4fv(shape.u.u_wy!, wy); gl.uniform4fv(shape.u.u_sx!, sx); gl.uniform4fv(shape.u.u_sy!, sy)
  }

  let layerS = 1
  /** Sends the transform for a mesh: the world's own, or that of a layer further away. */
  function place(p: Prog, look: MeshLook): void {
    const depth = look.depth ?? 1
    layerS = wx[3]!
    let ox = wx, oy = wy
    if (depth !== 1) {
      const refY = look.refY ?? 0
      layerS = (Math.max(0.05, 1 + (view.zoom - 1) * depth) * H) / SCREEN_H
      rows(lx, ly, view.x * depth, refY + (view.y - refY) * depth, layerS, view.roll * depth)
      ox = lx; oy = ly
    }
    use(p)
    gl.uniform4fv(p.u.u_wx!, ox); gl.uniform4fv(p.u.u_wy!, oy)
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true })
  canvas.addEventListener('webglcontextrestored', () => { lost = false; setup() })
  function use(p: Prog): void {
    if (current === p) return
    current = p
    gl.useProgram(p.p)
  }

  function uploadLetters(): void {
    const d = glyphs.dirty
    if (d.y1 <= d.y0) return
    gl.bindTexture(gl.TEXTURE_2D, atlas)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, d.y0, ATLAS_W, d.y1 - d.y0, gl.RED, gl.UNSIGNED_BYTE, glyphs.pixels, d.y0 * ATLAS_W)
    d.y0 = ATLAS_H; d.y1 = 0
  }

  function flush(): void {
    if (n === 0) return
    if (!lost) {
      uploadLetters()
      uploadPages()
      use(shape)
      gl.bindVertexArray(shapeVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, shapeBuf)
      gl.bufferData(gl.ARRAY_BUFFER, F, gl.STREAM_DRAW, 0, n * FLOATS)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
    }
    shapes += n; draws++
    n = 0
  }

  function put(kind: number, x: number, y: number, hx: number, hy: number, a0: number, a1: number, a2: number, a3: number, b0: number, b1: number, b2: number, b3: number, color: number, a: number): void {
    if (!(a > 0.002)) return
    if (n === MOST) flush()
    const i = n++ * FLOATS
    F[i] = x; F[i + 1] = y; F[i + 2] = hx; F[i + 3] = hy
    F[i + 4] = a0; F[i + 5] = a1; F[i + 6] = a2; F[i + 7] = a3
    F[i + 8] = b0; F[i + 9] = b1; F[i + 10] = b2; F[i + 11] = b3
    U[i + 12] = ((a >= 1 ? 255 : (a * 255 + 0.5) | 0) << 24) | ((color & 255) << 16) | (color & 0xff00) | ((color >> 16) & 255)
    U[i + 13] = kind | scr | rough
  }

  /** The clip space transform for a camera at x, y. */
  function rows(ox: Float32Array, oy: Float32Array, x: number, y: number, s: number, roll: number): void {
    const c = Math.cos(roll) * s, d = Math.sin(roll) * s
    ox[0] = (2 * c) / W; ox[1] = (-2 * d) / W; ox[2] = (-2 * (c * x - d * y)) / W; ox[3] = s
    oy[0] = (-2 * d) / H; oy[1] = (-2 * c) / H; oy[2] = (2 * (d * x + c * y)) / H; oy[3] = s
  }

  function quad(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, mx: number, my: number, hx: number, hy: number, inner: number, color: number, a: number): void {
    put(POLY | (inner << 16), mx, my, hx, hy, x0 - mx, y0 - my, x1 - mx, y1 - my, x2 - mx, y2 - my, x3 - mx, y3 - my, color, a)
  }

  function polyOf(pts: ArrayLike<number>, color: number, a: number): void {
    const m = pts.length >> 1
    if (m < 3) return
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0
    for (let i = 0; i < m; i++) {
      const x = pts[i * 2]!, y = pts[i * 2 + 1]!, j = i + 1 === m ? 0 : i + 1
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      area += x * pts[j * 2 + 1]! - pts[j * 2]! * y
    }
    // The edge formulas want clockwise on screen. Walk backwards if the caller went the other way.
    const at = area >= 0 ? 1 : -1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2
    const ix = (k: number): number => (at > 0 ? k : m - 1 - k) * 2
    for (let k = 1; k < m - 1; k += 2) {
      const last = k + 2 >= m, p = ix(0), q = ix(k), r = ix(k + 1), t = last ? ix(k + 1) : ix(k + 2)
      const inner = (k > 1 ? 1 : 0) | (k + 2 < m - 1 ? 8 : 0)
      // With only three corners left the third and fourth are the same point, and the closing edge is the fourth.
      quad(pts[p]!, pts[p + 1]!, pts[q]!, pts[q + 1]!, pts[r]!, pts[r + 1]!, pts[t]!, pts[t + 1]!, mx, my, hx, hy, inner, color, a)
    }
  }

  function measure(str: string, size: number, font: FontName = 'text'): number {
    let w = 0, last = 0
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i)
      if (last) w += glyphs.kern(font, last, c)
      w += glyphs.get(font, c).adv
      last = c
    }
    return w * size
  }

  const self: FullPainter = {
    get width() { return (SCREEN_H * W) / H },
    height: SCREEN_H,
    get px() { return wx[3]! },
    stats,
    ready: glyphs.load(),

    resize(cssW, cssH, scale) {
      const w = Math.max(1, Math.round(cssW * scale)), h = Math.max(1, Math.round(cssH * scale))
      W = w; H = h
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
    },

    begin(v) {
      view.x = v.x; view.y = v.y; view.zoom = v.zoom; view.roll = v.roll; view.w = v.w; view.h = v.h
      rows(wx, wy, v.x, v.y, (v.zoom * H) / SCREEN_H, v.roll)
      const s = H / SCREEN_H
      rows(sx, sy, W / 2 / s, SCREEN_H / 2, s, 0)
      n = 0; scr = 0; rough = 0; shapes = 0; draws = 0; drawing = true
      if (lost) return
      gl.clearColor(0.81, 0.65, 0.42, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      frameState()
    },

    end() {
      flush()
      drawing = false
      stats.shapes = shapes; stats.draws = draws
      if (!lost) gl.bindVertexArray(null)
    },

    space(which) { scr = which === 'screen' ? 256 : 0 },

    circle(x, y, r, color, a = 1) { if (r > 0) put(ELLIPSE, x, y, r, r, r, r, 0, 0, 1, 0, 0, 0, color, a) },
    ellipse(x, y, rx, ry, angle, color, a = 1) {
      if (rx > 0 && ry > 0) put(ELLIPSE, x, y, rx, ry, rx, ry, 0, 0, Math.cos(angle), Math.sin(angle), 0, 0, color, a)
    },
    ring(x, y, r, width, color, a = 1) {
      const h = width / 2
      if (r > 0 && h > 0) put(RING, x, y, r + h, r + h, r, h, 0, 0, 1, 0, 0, 0, color, a)
    },
    arc(x, y, r, width, from, to, color, a = 1) {
      const half = (to - from) / 2, h = width / 2
      if (!(half > 0) || !(r > 0)) return
      if (half >= Math.PI) { put(RING, x, y, r + h, r + h, r, h, 0, 0, 1, 0, 0, 0, color, a); return }
      const mid = from + half
      put(ARC, x, y, r + h, r + h, r, h, Math.sin(half), Math.cos(half), Math.cos(mid), Math.sin(mid), 0, 0, color, a)
    },
    box(x, y, w, h, color, a = 1, angle = 0, round = 0) {
      if (w > 0 && h > 0) put(BOX, x, y, w / 2, h / 2, w / 2, h / 2, Math.min(round, w / 2, h / 2), 0, angle === 0 ? 1 : Math.cos(angle), angle === 0 ? 0 : Math.sin(angle), 0, 0, color, a)
    },
    line(x0, y0, x1, y1, width, color, a = 1, endWidth = width) {
      const dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy), r0 = width / 2, r1 = endWidth / 2, m = r0 > r1 ? r0 : r1
      if (!(m > 0)) return
      const ux = len > 1e-4 ? dx / len : 1, uy = len > 1e-4 ? dy / len : 0
      put(LINE, (x0 + x1) / 2, (y0 + y1) / 2, len / 2 + m, m, len, r0, r1, 0, ux, uy, 0, 0, color, a)
    },
    tri(x0, y0, x1, y1, x2, y2, color, a = 1) {
      const lox = Math.min(x0, x1, x2), hix = Math.max(x0, x1, x2), loy = Math.min(y0, y1, y2), hiy = Math.max(y0, y1, y2)
      const mx = (lox + hix) / 2, my = (loy + hiy) / 2, hx = (hix - lox) / 2, hy = (hiy - loy) / 2
      if ((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) >= 0) quad(x0, y0, x1, y1, x2, y2, x2, y2, mx, my, hx, hy, 0, color, a)
      else quad(x0, y0, x2, y2, x1, y1, x1, y1, mx, my, hx, hy, 0, color, a)
    },
    poly(pts, color, a = 1) { polyOf(pts, color, a) },
    addPage(page) { pages.push(page); return pages.length - 1 },
    sprite(s: Sprite, x, y, sx = 1, sy = sx, angle = 0, a = 1, tint = 0xffffff, flash = 0) {
      const w = s.w * sx, h = s.h * sy, ox = (0.5 - s.ax) * w, oy = (0.5 - s.ay) * h
      const c = angle === 0 ? 1 : Math.cos(angle), q = angle === 0 ? 0 : Math.sin(angle)
      // Mirrored: the size stays positive and the picture is read backwards.
      const fx = w < 0, fy = h < 0
      put(SPRITE, x + c * ox - q * oy, y + q * ox + c * oy, fx ? -w / 2 : w / 2, fy ? -h / 2 : h / 2, fx ? s.u + s.uw : s.u, fy ? s.v + s.vh : s.v, fx ? -s.uw : s.uw, fy ? -s.vh : s.vh, c, q, s.page, flash, tint, a)
    },
    glow(x, y, r, color, a = 1) { if (r > 0) put(GLOW, x, y, r, r, r, 0, 0, 0, 1, 0, 0, 0, color, a) },

    text(str, x, y, size, color, a = 1, style = PLAIN) {
      const font: FontName = style.font ?? 'text', align = style.align ?? 'left', ang = style.angle ?? 0, line = style.outline ?? 0
      const c = ang === 0 ? 1 : Math.cos(ang), s = ang === 0 ? 0 : Math.sin(ang)
      const start = align === 'left' ? 0 : -measure(str, size, font) * (align === 'center' ? 0.5 : 1)
      const range = glyphs.range(font) * size
      // All outlines first, or each letter's outline would cover its neighbour.
      for (let pass = line > 0 ? 0 : 1; pass < 2; pass++) {
        let pen = start, last = 0
        const col = pass === 0 ? style.outlineColor ?? 0x1b1a2e : color, grow = pass === 0 ? Math.min(line, range * 0.46) : 0
        for (let i = 0; i < str.length; i++) {
          const code = str.charCodeAt(i)
          if (last) pen += glyphs.kern(font, last, code) * size
          last = code
          const g = glyphs.get(font, code)
          if (g.w > 0) {
            const hw = (g.w * size) / 2, hh = (g.h * size) / 2, px = pen + g.x * size + hw, py = g.y * size + hh
            put(GLYPH, x + c * px - s * py, y + s * px + c * py, hw, hh, g.u, g.v, g.uw, g.vh, c, s, range, grow, col, a)
          }
          pen += g.adv * size
        }
      }
    },
    measure,

    mesh(data) {
      const m: LiveMesh = { id: nextMesh++, data, vao: null, vb: null, ib: null, n: data.index.length }
      meshes.add(m)
      if (!lost) uploadMesh(m)
      return m
    },
    freeMesh(h) {
      const m = h as LiveMesh
      if (!meshes.delete(m) || lost) return
      gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib)
    },
    dry(k) { rough = (Math.max(0, Math.min(255, Math.round(k * 255))) << 24) >>> 0 },
    setGrain(c) {
      const x = c.getContext('2d') as CanvasRenderingContext2D, n = c.width, m = n * n, d = x.getImageData(0, 0, n, n).data
      const v = new Float32Array(m), soft = new Float32Array(m), half = new Float32Array(m), R = 14
      for (let i = 0; i < m; i++) v[i] = soft[i] = d[i * 4]!
      // Take the broad light and dark patches out: they read as clouds. Tooth and fibres are what makes paper.
      for (let pass = 0; pass < 2; pass++) {
        const from = pass ? half : v, to = pass ? soft : half, step = pass ? n : 1, line = pass ? 1 : n
        for (let j = 0; j < n; j++) {
          let sum = 0
          for (let i = -R; i <= R; i++) sum += from[j * line + ((i + n) % n) * step]!
          for (let i = 0; i < n; i++) { to[j * line + i * step] = sum / (2 * R + 1); sum += from[j * line + ((i + R + 1) % n) * step]! - from[j * line + ((i - R + n) % n) * step]! }
        }
      }
      let sq = 0
      for (let i = 0; i < m; i++) { v[i] = v[i]! - soft[i]! * 0.9; sq += v[i]! }
      const mean = sq / m
      sq = 0
      for (let i = 0; i < m; i++) sq += (v[i]! - mean) ** 2
      const dev = Math.sqrt(Math.max(1e-3, sq / m))
      grain = new Uint8Array(m); grainSize = n
      for (let i = 0; i < m; i++) grain[i] = Math.max(0, Math.min(255, 128 + ((v[i]! - mean) / dev) * 34))
      uploadGrain()
    },
    grade(tone, k) { gradeTone = tone; gradeK = k },
    drawPaper(h, flat = 0, color = 0xfffaf0, border = 0.11, tooth = 0.3) {
      flush()
      const m = h as LiveMesh
      draws++
      if (lost || !drawing || !m.vao) return
      use(paper)
      gl.uniform4f(paper.u.u_look!, tooth, tooth * 0.23, border, flat)
      sendGrade(paper)
      gl.uniform3f(paper.u.u_flat!, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255)
      gl.disable(gl.BLEND) // nothing lies under the paper, and not mixing saves time on every pixel of the screen
      gl.bindVertexArray(m.vao)
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0)
      gl.enable(gl.BLEND)
    },
    drawSheet(h, look = NO_LOOK) {
      flush()
      const m = h as LiveMesh, tint = look.tint ?? 0xffffff
      draws++
      if (lost || !drawing || !m.vao || m.n === 0) return
      uploadPages()
      place(sheet, look)
      sendGrade(sheet)
      gl.uniform3f(sheet.u.u_off!, look.x ?? 0, look.y ?? 0, look.time ?? 0)
      gl.uniform4f(sheet.u.u_tint!, (tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255, look.tintA ?? 1)
      gl.bindVertexArray(m.vao)
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0)
    },
  }
  setup()
  return self
}
