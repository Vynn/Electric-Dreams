// SPDX-License-Identifier: GPL-3.0-or-later
//
// Aurora's fragment shader, as a Cogl snippet in two parts: declarations, and the code
// that replaces the fragment's colour. compat.js hands them to Shell.GLSLEffect (GNOME
// 50) or Clutter.ShaderEffect (51). Plain GLSL 1.10 / ES 1.00: no arrays, no textures.
// Colours are worked in sRGB values, as CSS blends them, to match the prototype.
//
// Spanning (milestone 4): blobs and grain are in this monitor's pixels; the glow and the
// vignette are laid over the whole canvas, through u_origin and u_canvas. With u_origin
// at 0 and u_canvas equal to u_size, it draws exactly what the milestone 3 shader drew.
//
// The design study (design/spanning.html) runs a copy of this in WebGL; keep the two the
// same when either changes. design/clock-over-aurora.html has the milestone 3 version.

export const DECLARATIONS = `
uniform vec2 u_size;        // this monitor's size in pixels
uniform vec2 u_origin;      // where it sits in the canvas, in pixels
uniform vec2 u_canvas;      // the canvas size; for one monitor, u_size with u_origin 0
uniform vec3 u_base;        // palette: ground, glow at the bottom, five blob colours
uniform vec3 u_glow;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_c4;
uniform vec3 u_b0;          // blobs: centre x, y and radius, in this monitor's pixels
uniform vec3 u_b1;
uniform vec3 u_b2;
uniform vec3 u_b3;
uniform vec3 u_b4;
uniform float u_grain_seed; // changes a few times a second, or stays put
uniform float u_grain;      // grain strength
uniform float u_level;      // overall brightness, 1.0 as designed

float ed_hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// One blob, composited as the prototype's CSS does it: each blob is screen-blended
// with the blobs under it inside the field, at 55 % opacity; col and a are the field's
// colour (not premultiplied) and coverage so far.
void ed_blob(vec2 p, vec3 b, vec3 c, inout vec3 col, inout float a) {
  float t = clamp(length(p - b.xy) / b.z, 0.0, 1.0);
  float s = 0.55 * (1.0 - t);
  vec3 scr = col + c - col * c;
  vec3 co = s * (1.0 - a) * c + s * a * scr + (1.0 - s) * a * col;
  float ao = s + a * (1.0 - s);
  col = ao > 0.0 ? co / ao : vec3(0.0);
  a = ao;
}
`;

export const CODE = `
vec2 uv = cogl_tex_coord_in[0].xy;
vec2 p = uv * u_size;               // this monitor's pixels: blobs and grain
vec2 c = (p + u_origin) / u_canvas; // place in the canvas, 0 to 1: glow and vignette

// Ground: an elliptical glow rising from below the bottom edge.
vec2 q = (c - vec2(0.5, 1.15)) / vec2(1.2, 0.9);
vec3 col = mix(u_glow, u_base, clamp(length(q) / 0.7, 0.0, 1.0));

// The field of blobs, then laid over the ground.
vec3 f = vec3(0.0);
float fa = 0.0;
ed_blob(p, u_b0, u_c0, f, fa);
ed_blob(p, u_b1, u_c1, f, fa);
ed_blob(p, u_b2, u_c2, f, fa);
ed_blob(p, u_b3, u_c3, f, fa);
ed_blob(p, u_b4, u_c4, f, fa);
col = f * fa + col * (1.0 - fa);

// Grain, overlay-blended, so gradients don't band on 8-bit panels.
float n = ed_hash(floor(p) + u_grain_seed);
vec3 ov = mix(2.0 * col * n, 1.0 - 2.0 * (1.0 - col) * (1.0 - n), step(0.5, col));
col = mix(col, ov, u_grain);

// Vignette.
float v = length((c - 0.5) * 2.0) / 1.41421;
col *= 1.0 - 0.55 * clamp((v - 0.45) / 0.55, 0.0, 1.0);

cogl_color_out = vec4(col * u_level, 1.0);
`;

// Uniform names and their sizes, in the order module.js sets them.
export const UNIFORMS = Object.freeze({
    u_size: 2,
    u_origin: 2,
    u_canvas: 2,
    u_base: 3,
    u_glow: 3,
    u_c0: 3,
    u_c1: 3,
    u_c2: 3,
    u_c3: 3,
    u_c4: 3,
    u_b0: 3,
    u_b1: 3,
    u_b2: 3,
    u_b3: 3,
    u_b4: 3,
    u_grain_seed: 1,
    u_grain: 1,
    u_level: 1,
});
