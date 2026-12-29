// The programs that draw everything.
//
// shape   one batch of rectangles: circles, lines and letters from a distance formula, sprites from the pages
// sheet   drawings laid out once in a mesh: the ground, plants, the distance
// paper   the sheet of paper under it all
//
// Colours leave every program multiplied by their alpha, so light that adds to the picture is simply
// a colour with alpha 0, and one blend mode serves all.

export const ELLIPSE = 0, RING = 1, ARC = 2, BOX = 3, LINE = 4, POLY = 5, GLOW = 6, GLYPH = 7, SPRITE = 8

export const SHAPE_VS = `#version 300 es
layout(location=0) in vec4 i_rect;  // middle, half size
layout(location=1) in vec4 i_a;     // depends on the kind, see the pixel shader
layout(location=2) in vec4 i_b;     // xy: direction of the shape's own x axis (not for polygons)
layout(location=3) in vec4 i_col;
layout(location=4) in uvec4 i_kind; // kind, 1 = screen space, polygon: which edges are inside a bigger shape, how dry the brush is
uniform vec4 u_wx, u_wy, u_sx, u_sy; // rows of the world and the screen transform; w = pixels per unit
uniform mediump sampler2DArray u_pages;
out vec2 v_p;
flat out vec4 v_a, v_b, v_c;
flat out vec4 v_col;
flat out int v_kind;
flat out float v_s;
flat out float v_dry;
out vec2 v_w;

// An edge as a line whose value is the distance outside it. An edge without length is outside of nothing.
vec3 edge(vec2 a, vec2 b) {
  vec2 e = b - a; float l = length(e);
  if (l < 1e-4) return vec3(0., 0., -1e6);
  vec2 n = vec2(e.y, -e.x) / l;
  return vec3(n, -dot(n, a));
}

void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  int k = int(i_kind.x);
  bool scr = i_kind.y == 1u;
  float s = scr ? u_sx.w : u_wx.w;
  vec2 half_ = i_rect.zw, axis = i_b.xy;
  vec4 a = i_a, b = i_b, col = i_col;
  float thin = 1.;
  v_c = vec4(0.);
  if (k == ${LINE}) {
    // Thinner than a pixel: keep a pixel's width and fade instead, or it would flicker.
    float m = max(a.y, a.z), w = max(m, .5 / s);
    thin = m / w; a.y *= w / max(m, 1e-5); a.z *= w / max(m, 1e-5);
    half_ += w - m;
    float bb = clamp((a.y - a.z) / max(a.x, 1e-4), -.999, .999);
    b.zw = vec2(bb, sqrt(1. - bb * bb));
  } else if (k == ${RING} || k == ${ARC}) {
    float w = max(a.y, .5 / s);
    thin = a.y / w; half_ += w - a.y; a.y = w;
  } else if (k == ${POLY}) {
    axis = vec2(1., 0.);
    // The last edge is worked out backwards, so two pieces that share it agree to the last bit about who owns a pixel.
    vec3 e0 = edge(i_a.xy, i_a.zw), e1 = edge(i_a.zw, i_b.xy), e2 = edge(i_b.xy, i_b.zw), e3 = -edge(i_a.xy, i_b.zw);
    a = vec4(e0, e3.x); b = vec4(e1, e3.y); v_c = vec4(e2, e3.z);
  }
  vec2 l = c * (half_ + (k == ${GLYPH} || k == ${SPRITE} ? 0. : 1. / s));
  v_p = l;
  if (k == ${GLYPH}) v_p = a.xy + (c * .5 + .5) * a.zw;
  if (k == ${SPRITE}) {
    // a: the rectangle in the page in pixels. The level of detail is worked out here, once for the whole sprite.
    v_p = (a.xy + (c * .5 + .5) * a.zw) / vec2(textureSize(u_pages, 0).xy);
    vec2 r = abs(a.zw) / max(half_ * 2. * s, .01);
    v_c.x = max(0., .5 * log2(max(r.x * r.y, 1.)) - .3);
  }
  vec3 p = vec3(i_rect.xy + axis * l.x + vec2(-axis.y, axis.x) * l.y, 1.);
  gl_Position = scr ? vec4(dot(p, u_sx.xyz), dot(p, u_sy.xyz), 0., 1.) : vec4(dot(p, u_wx.xyz), dot(p, u_wy.xyz), 0., 1.);
  v_a = a; v_b = b;
  v_col = vec4(col.rgb * col.a, col.a) * thin;
  v_kind = k | (int(i_kind.z) << 4);
  v_s = s;
  v_dry = float(i_kind.w) / 255.;
  v_w = (i_rect.xy + axis * l.x + vec2(-axis.y, axis.x) * l.y) / 384.;
}`

export const SHAPE_FS = `#version 300 es
precision highp float;
in vec2 v_p;
flat in vec4 v_a, v_b, v_c;
flat in vec4 v_col;
flat in int v_kind;
flat in float v_s;
flat in float v_dry;
in vec2 v_w;
uniform sampler2D u_atlas, u_grain;
uniform mediump sampler2DArray u_pages;
out vec4 o;
void main() {
  int k = v_kind & 15;
  if (k == ${SPRITE}) {
    // b.z: page, b.w: how white it flashes. The page holds colours already multiplied by alpha.
    vec4 t = textureLod(u_pages, vec3(v_p, v_b.z), v_c.x);
    o = vec4(mix(t.rgb * v_col.rgb, vec3(t.a) * v_col.a, v_b.w), t.a * v_col.a);
    return;
  }
  float d;
  if (k == ${ELLIPSE}) {
    vec2 q = v_p / v_a.xy; float l = length(q);
    d = l < .01 ? -1e3 : l * (l - 1.) / length(q / v_a.xy);
  } else if (k == ${GLYPH}) {
    // b.z: units per step of the stored distance, b.w: how far the letter is grown (outlines)
    d = (.5 - textureLod(u_atlas, v_p, 0.).r) * v_b.z - v_b.w;
  } else if (k == ${LINE}) {
    // a: length, radius at the start, radius at the end. The start is at -length/2.
    vec2 p = vec2(v_p.x + v_a.x * .5, abs(v_p.y));
    float t = p.x * v_b.w - p.y * v_b.z;
    if (t < 0.) d = length(p) - v_a.y;
    else if (t > v_b.w * v_a.x) d = length(p - vec2(v_a.x, 0.)) - v_a.z;
    else d = p.x * v_b.z + p.y * v_b.w - v_a.y;
  } else if (k == ${BOX}) {
    vec2 q = abs(v_p) - v_a.xy + v_a.z;
    d = min(max(q.x, q.y), 0.) + length(max(q, 0.)) - v_a.z;
  } else if (k == ${RING}) {
    d = abs(length(v_p) - v_a.x) - v_a.y;
  } else if (k == ${ARC}) {
    // a: radius, half width, then sine and cosine of half the angle; the x axis points at the middle of the arc.
    vec2 p = vec2(v_p.x, abs(v_p.y));
    d = (p.y * v_a.w > p.x * v_a.z ? length(p - v_a.x * v_a.wz) : abs(length(p) - v_a.x)) - v_a.y;
  } else if (k == ${GLOW}) {
    float t = max(0., 1. - dot(v_p, v_p) / (v_a.x * v_a.x));
    o = vec4(v_col.rgb * t * t, 0.);
    return;
  } else {
    // Four straight edges. Edges shared with the next piece are cut hard, so no seam shows between pieces.
    vec4 e = vec4(dot(v_a.xyz, vec3(v_p, 1.)), dot(v_b.xyz, vec3(v_p, 1.)), dot(v_c.xyz, vec3(v_p, 1.)), dot(vec3(v_a.w, v_b.w, v_c.w), vec3(v_p, 1.)));
    int in_ = v_kind >> 4;
    if ((in_ & 1) != 0) { if (e.x > 0.) discard; e.x = -1e6; }
    if ((in_ & 8) != 0) { if (e.w >= 0.) discard; e.w = -1e6; }
    d = max(max(e.x, e.y), max(e.z, e.w));
  }
  float cover = clamp(.5 - d * v_s, 0., 1.);
  if (v_dry > 0.) {
    // A dry brush only touches the high spots of the paper, less and less towards its edges.
    float g = textureLod(u_grain, v_w, 0.).r - .5;
    cover *= clamp((g + .62 - v_dry * .62 - .12 * clamp(1. + d * .25, 0., 1.)) * 7., 0., 1.);
  }
  o = v_col * cover;
}`

// Drawings laid out once: terrain, plants, the distance. sway moves the tips of plants.
export const SHEET_VS = `#version 300 es
layout(location=0) in vec2 a_pos;
layout(location=1) in vec2 a_uv; // pixels in the page
layout(location=2) in vec4 a_col;
layout(location=3) in vec2 a_more; // page, sway
uniform vec4 u_wx, u_wy, u_tint;
uniform vec3 u_off; // x, y, time
uniform mediump sampler2DArray u_pages;
out highp vec3 v_uv;
out vec4 v_col;
void main() {
  vec2 q = a_pos + u_off.xy;
  float t = u_off.z;
  q.x += a_more.y * (sin(t * 1.3 + q.x * .011) + .45 * sin(t * 2.9 + q.x * .037));
  vec3 p = vec3(q, 1.);
  gl_Position = vec4(dot(p, u_wx.xyz), dot(p, u_wy.xyz), 0., 1.);
  v_uv = vec3(a_uv / vec2(textureSize(u_pages, 0).xy), a_more.x);
  v_col = vec4(a_col.rgb * a_col.a, a_col.a) * vec4(u_tint.rgb, 1.) * u_tint.a;
}`

export const SHEET_FS = `#version 300 es
precision mediump float;
in highp vec3 v_uv;
in vec4 v_col;
uniform mediump sampler2DArray u_pages;
uniform vec4 u_grade; // the one tone everything fades towards, and how far
out vec4 o;
void main() {
  o = texture(u_pages, v_uv, -.3) * v_col;
  o.rgb = mix(o.rgb, dot(o.rgb, vec3(.3, .55, .15)) * u_grade.rgb, u_grade.a);
}`

// The sheet itself. It covers the whole screen, so it does as little as possible for each pixel:
// the colour of the place, the grain once close and once stretched for the mottling, darker borders.
export const PAPER_VS = `#version 300 es
layout(location=0) in vec2 a_pos;
layout(location=2) in vec4 a_col;
uniform vec4 u_wx, u_wy;
out highp vec2 v_g, v_m;
out vec2 v_s;
out vec3 v_col;
void main() {
  vec3 p = vec3(a_pos, 1.);
  gl_Position = vec4(dot(p, u_wx.xyz), dot(p, u_wy.xyz), 0., 1.);
  v_g = a_pos / 384.; v_m = a_pos.yx / 2900. + .37; v_s = gl_Position.xy; v_col = a_col.rgb;
}`

export const PAPER_FS = `#version 300 es
precision mediump float;
in highp vec2 v_g, v_m;
in vec2 v_s;
in vec3 v_col;
uniform sampler2D u_grain;
uniform vec4 u_look; // grain, mottling, dark borders, how far it is turned to one plain colour
uniform vec3 u_flat;
uniform vec4 u_grade;
out vec4 o;
void main() {
  float g = texture(u_grain, v_g).r - .5, m = texture(u_grain, v_m, 3.).r - .5;
  vec2 q = v_s * v_s;
  float k = 1. + g * u_look.x + m * u_look.y - (q.x * q.x + q.y * q.y) * u_look.z;
  vec3 q3 = v_col * k;
  // The grain also hides the steps a dark gradient would show.
  q3 = mix(q3, dot(q3, vec3(.3, .55, .15)) * u_grade.rgb, u_grade.a);
  o = vec4(mix(q3, u_flat, u_look.w), 1.);
}`
