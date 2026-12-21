// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Rain's fragment shader: a garden through a wet window, for compat.js. The same text
// as the design study's (design/rain.html); a unit test compares them.
//
// GARDEN works out the garden for every pixel: sky, far and near trees, shrubs, a lawn and
// light caught on wet leaves, out of focus behind the glass. GLASS adds the fog, fine
// droplets and the drops. Its one texture (cogl_sampler0) is this monitor's water layer,
// what the actor under the effect draws (water.js): red is the water's depth, and blue
// over red is where the fog is cleared. A drop is a small lens: its depth and slope say
// how far across the garden it looks, upside down.

export const GARDEN = `
uniform vec2 u_canvas;      // the canvas size, in pixels
uniform float u_time;       // seconds of motion, the same on every monitor
uniform float u_seed;       // 0 to 1, the same on every monitor
uniform vec3 u_sky;         // the light at this time of day: the sky low and high,
uniform vec3 u_sky_hi;      // leaves in shade and in light, the lawn, light caught on
uniform vec3 u_leaf;        // wet leaves
uniform vec3 u_leaf_hi;
uniform vec3 u_lawn;
uniform vec3 u_glint;
uniform float u_moon;       // 1 on a moonlit night, 0 by day
uniform float u_blur;       // tuning: how far out of focus, 1 as designed
uniform float u_glints;     // tuning: light caught on wet leaves, 1 as designed

float ed_hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float ed_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = ed_hash(i);
  float b = ed_hash(i + vec2(1.0, 0.0));
  float c = ed_hash(i + vec2(0.0, 1.0));
  float d = ed_hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float ed_fbm(vec2 p) {
  return (0.5 * ed_noise(p) + 0.25 * ed_noise(p * 2.03 + 17.1) +
          0.125 * ed_noise(p * 4.07 + 31.7)) / 0.875;
}

// The garden at s, out of focus. sharp, 0 to 1, narrows the blur.
vec3 ed_garden(vec2 s, float sharp) {
  vec2 o = vec2(u_seed * 71.0, u_seed * 37.0);
  float blur = mix(0.07, 0.03, sharp) * u_blur;
  float t = u_time;
  float aspect = u_canvas.x / u_canvas.y;

  // Sky, lighter low down; on a moonlit night the moon glows behind the cloud.
  vec3 col = mix(u_sky_hi, u_sky, smoothstep(0.0, 0.5, s.y));
  vec2 m = (s - vec2(aspect * 0.68, 0.1)) / vec2(0.32, 0.2);
  col = mix(col, u_glint, u_moon * 0.5 * exp(-dot(m, m)));

  // The lawn, below a soft, uneven line.
  float hor = 0.76 + 0.06 * (ed_fbm(vec2(s.x * 1.3, 3.0) + o) - 0.5);
  float lawn = smoothstep(hor - blur, hor + blur, s.y);
  float near = clamp((s.y - hor) / (1.0 - hor), 0.0, 1.0);
  col = mix(col, u_lawn * mix(1.2, 0.7, near), lawn);

  vec2 sway = vec2(0.010 * sin(t * 0.23 + s.y * 4.0), 0.005 * sin(t * 0.19 + s.x * 3.0));
  float tone = ed_fbm((s + sway) * vec2(4.0, 3.2) + o + 5.0);
  vec3 leaves = mix(u_leaf, u_leaf_hi, smoothstep(mix(0.25, 0.35, sharp), mix(0.8, 0.65, sharp), tone));

  // Far trees, hazy with distance, crowns against the sky, a few trunks below them.
  float farTop = 0.08 + 0.3 * ed_fbm(vec2(s.x * 2.6, 7.0) + o);
  float far = smoothstep(farTop - blur, farTop + blur, s.y) * (1.0 - lawn);
  col = mix(col, mix(leaves, u_sky, 0.35), far);
  // A trunk may stand in each cell, somewhere in its middle. Its soft edge reaches into
  // the cells beside it, so each point looks at three; the edge stops short of a fourth.
  float tx = s.x / 0.23;
  float trunk = 0.0;
  for (int i = -1; i <= 1; i++) {
    float tcell = floor(tx) + float(i);
    float th = ed_hash(vec2(tcell, 5.0) + o);
    float away = abs(tx - tcell - 0.3 - 0.4 * th) * 0.23;
    trunk = max(trunk, (1.0 - smoothstep(0.02, min(0.02 + blur * 3.0, 0.29), away)) * step(th, 0.55));
  }
  trunk *= smoothstep(farTop + 0.12, farTop + 0.3, s.y) * (1.0 - lawn);
  col = mix(col, u_leaf * 0.55, trunk * 0.7);

  // Nearer trees and hedges, fuller and richer, with a few gaps of sky.
  float top = 0.2 + 0.3 * ed_fbm(vec2(s.x * 1.9, 1.0) + o + sway * 2.0);
  float trees = smoothstep(top - blur, top + blur, s.y) * (1.0 - 0.85 * lawn);
  float gaps = smoothstep(0.62, 0.62 + 3.0 * blur, ed_fbm((s + sway) * vec2(5.0, 4.0) + o + 9.0)) *
               (1.0 - smoothstep(top, top + 0.25, s.y));
  col = mix(col, leaves, trees * (1.0 - gaps));

  // Shrubs close to the window, darker, at the sides and low down.
  float side = abs(s.x / aspect - 0.5) * 2.0;
  float shrubs = ed_fbm((s + sway * 1.6) * 1.6 + o + 13.0) + 0.5 * side * side + 0.4 * (s.y - 0.6);
  float shrub = smoothstep(0.64 - blur, 0.64 + blur, shrubs);
  col = mix(col, mix(u_leaf * 0.7, u_leaf_hi * 0.8, tone), shrub);

  // Light caught on wet leaves: soft discs, flickering as the leaves move.
  vec2 g = (s + sway * 0.5) / 0.085;
  vec2 base = floor(g - 0.5);
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 cell = base + vec2(float(i), float(j));
      float h = ed_hash(cell + o);
      vec2 c = cell + 0.25 + 0.5 * vec2(ed_hash(cell + o + 3.1), ed_hash(cell + o + 7.3));
      float r = mix(0.2, 0.45, ed_hash(cell + o + 11.0));
      float disc = 1.0 - smoothstep(r * mix(0.55, 0.8, sharp), r, length(g - c));
      float b = (0.3 + 0.7 * fract(h * 13.0)) * (0.65 + 0.35 * sin(t * (0.4 + h) + h * 40.0));
      col += u_glint * disc * b * step(h, 0.32) * (0.25 + 0.75 * max(trees, shrub)) * 0.2 * u_glints;
    }
  }
  return col;
}
`;

export const GLASS = `
uniform vec2 u_size;        // this monitor's size, in pixels
uniform vec2 u_origin;      // where it sits in the canvas, in pixels
uniform float u_px;         // pixels per logical pixel
uniform float u_unit;       // pixels per simulation unit
uniform vec3 u_fog_col;     // the fog's colour at this time of day
uniform float u_fog;        // how fogged the glass is, 0 to 1
uniform float u_grain_seed; // changes a few times a second
uniform float u_level;      // overall brightness
// From the tuning panel; constants once the look is settled.
uniform float u_fog_uneven; // how uneven the fog is, 0 to 1
uniform float u_fog_low;    // how much more fog there is low on the glass
uniform float u_fog_grain;  // the condensation's grain
uniform float u_fog_drops;  // how much of the fog lies over drops, 0 to 1
uniform float u_lens;       // how wide a drop sees, in canvas heights from its middle
uniform float u_lens_light; // how much a drop brightens what it shows
uniform float u_rim;        // how dark a drop's rim is, 0 to 1
uniform float u_edge;       // how soft a drop's edge is, in depth
uniform float u_mist;       // fine droplets: how many, 0 to 1
uniform float u_mist_size;  // fine droplets: the largest radius, in logical pixels

const float ED_DEPTH = 0.42;    // the water layer's depth at a drop's edge (its sprites')

float ed_depth(vec2 uv) {
  return texture2D(cogl_sampler0, uv).r;
}

// Fine droplets between the simulated drops, drawn here rather than as actors: each
// cell of the glass may hold one, which swells and dries over a minute or two. Returns
// where q lies in it (xy, -1 to 1 across, y down) and how much it covers q (z).
vec3 ed_mist(vec2 q) {
  float cell = u_mist_size * 4.0;
  vec2 c = floor(q / cell);
  float h = ed_hash(c + vec2(u_seed * 37.0, 5.3));
  if (h > u_mist)
    return vec3(0.0);
  vec2 centre = (c + 0.3 + 0.4 * vec2(ed_hash(c + 1.7), ed_hash(c + 9.2))) * cell;
  float life = 0.5 + 0.5 * sin(u_time * (0.04 + 0.06 * fract(h * 7.0)) + h * 40.0);
  float r = u_mist_size * (0.35 + 0.65 * fract(h * 13.0)) * smoothstep(0.05, 0.4, life);
  vec2 n = (q - centre) / max(r, 0.001);
  return vec3(n, clamp((1.0 - length(n)) * r * u_px, 0.0, 1.0));
}

// The glass at q (logical pixels of the canvas), wuv its place in this monitor's water
// layer. fog scales the fog: 0 where the glass has been wiped.
vec3 ed_glass(vec2 q, vec2 wuv, float fog) {
  float h = u_canvas.y / u_px;
  vec2 s = q / h;
  vec2 o = vec2(u_seed * 113.0, u_seed * 59.0);

  // The water layer: red is depth, blue over red is a trail through the fog.
  vec4 w = texture2D(cogl_sampler0, wuv);
  float depth = w.r;
  float clear = clamp((w.b - w.r) / max(1.0 - w.r, 0.02), 0.0, 1.0);

  // Fog lifts the light toward its own colour, more low on the glass, with a fine grain
  // of condensation; a trail clears it, and the garden there is a little sharper.
  float f = u_fog * fog * (1.0 - 0.5 * u_fog_uneven + u_fog_uneven * ed_fbm(q / 240.0 + o)) *
            (1.0 - 0.5 * u_fog_low + u_fog_low * s.y);
  f = clamp(f, 0.0, 1.0) * (1.0 - clear);
  vec3 garden = ed_garden(s, max(1.0 - fog, 0.3 * clear));
  vec3 col = mix(garden, u_fog_col, f * 0.6);
  col += (ed_hash(floor(q * u_px) + o) - 0.5) * u_fog_grain * f;

  // Fine droplets, swept away where a drop has run: each a tiny lens lit as the drops
  // are, brighter at its bottom (the sky), darker at its rim, under some of the fog.
  vec3 m = ed_mist(q);
  float mist = m.z * (1.0 - clear);
  if (mist > 0.0) {
    vec3 mcol = garden * (0.8 + 0.45 * smoothstep(-0.3, 0.9, m.y)) * u_lens_light;
    mcol *= 1.0 - u_rim * 0.7 * smoothstep(0.5, 1.0, length(m.xy));
    col = mix(col, mix(mcol, u_fog_col, f * 0.6 * u_fog_drops), mist);
  }

  // A drop is a small lens. Its depth rises from its edge to its middle; rho runs from
  // 0 in the middle to 1 at the edge, and the slope points inward. So the view through
  // it reaches further out the nearer the edge, on the far side: the garden wide, upside
  // down (the sky at its bottom) and sharper, a little brighter, darker at the rim where
  // the water bends the light away, under some of the fog.
  float water = smoothstep(ED_DEPTH - 0.6 * u_edge, ED_DEPTH + u_edge, depth);
  if (water > 0.0) {
    vec2 d = vec2(max(0.6 * u_unit, 1.0)) / u_size;
    vec2 slope = vec2(ed_depth(wuv + vec2(d.x, 0.0)) - ed_depth(wuv - vec2(d.x, 0.0)),
                      ed_depth(wuv + vec2(0.0, d.y)) - ed_depth(wuv - vec2(0.0, d.y)));
    float rho = sqrt(1.0 - clamp((depth - ED_DEPTH) / (1.0 - ED_DEPTH), 0.0, 1.0));
    vec2 inward = slope / max(length(slope), 0.0001);
    vec3 dcol = ed_garden(s + inward * rho * u_lens, 1.0) * u_lens_light;
    dcol *= 1.0 - u_rim * smoothstep(0.6, 0.98, rho);
    col = mix(col, mix(dcol, u_fog_col, f * 0.6 * u_fog_drops), water);
  }
  return col;
}

// Grain, so gradients don't band on 8-bit panels, and the window's edges in shadow.
vec3 ed_finish(vec3 col, vec2 p) {
  float n = ed_hash(floor(p) + u_grain_seed);
  vec3 ov = mix(2.0 * col * n, 1.0 - 2.0 * (1.0 - col) * (1.0 - n), step(0.5, col));
  col = mix(col, ov, 0.05);
  vec2 c = (p + u_origin) / u_canvas;
  float v = length((c - 0.5) * 2.0) / 1.41421;
  return col * (1.0 - 0.4 * clamp((v - 0.5) / 0.5, 0.0, 1.0)) * u_level;
}
`;

export const DECLARATIONS = GARDEN + GLASS;

export const CODE = `
vec2 p = cogl_tex_coord_in[0].xy * u_size;   // this monitor's pixels
vec3 col = ed_glass((p + u_origin) / u_px, cogl_tex_coord_in[0].xy, 1.0);
cogl_color_out = vec4(ed_finish(col, p), 1.0);
`;

// Every uniform and how many numbers it takes.
export const UNIFORMS = Object.freeze({
    u_canvas: 2,
    u_time: 1,
    u_seed: 1,
    u_sky: 3,
    u_sky_hi: 3,
    u_leaf: 3,
    u_leaf_hi: 3,
    u_lawn: 3,
    u_glint: 3,
    u_moon: 1,
    u_blur: 1,
    u_glints: 1,
    u_size: 2,
    u_origin: 2,
    u_px: 1,
    u_unit: 1,
    u_fog_col: 3,
    u_fog: 1,
    u_grain_seed: 1,
    u_level: 1,
    u_fog_uneven: 1,
    u_fog_low: 1,
    u_fog_grain: 1,
    u_fog_drops: 1,
    u_lens: 1,
    u_lens_light: 1,
    u_rim: 1,
    u_edge: 1,
    u_mist: 1,
    u_mist_size: 1,
});
