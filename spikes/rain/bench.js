// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decisions 11 and 12 ("Rain: ways to simulate the drops" in
// docs/research/gnome-shell-extension.md). Not shipped and not part of the tests. The
// shared part of the two runners: spike.js (a nested Shell, run.sh) and ext/extension.js
// (your own session, install.sh).
//
// It runs the third rain study (design/rain.html) as the extension would, to measure
// it on two 4K screens:
// - The glass shader is the study's, word for word (GARDEN_DECLARATIONS, GLASS_PART
//   and GLASS_CODE, copied from the study): the garden worked out for every pixel, out of
//   focus through the fog and sharper through each drop, which it draws as a lens from
//   the water layer (cogl_sampler0, its one texture). The light is the overcast day's,
//   fixed: the cost is the same at any hour.
// - The drops are the study's simulation, in units where the primary monitor is 800
//   high: rain spatters, spreads and pulls back; drops merge and round up; heavy drops
//   creep; past a size they run straight down, moved sideways only by drops they meet,
//   shedding beads and leaving trails that the fog closes in on from the sides; small
//   runners slow when they merge and catch now and then, and from three times the
//   running size a drop is at its critical speed and sweeps its path clear; a fresh
//   raindrop can knock a heavy drop loose. At most 375
//   drops, 20 of them running, and 200 trail pieces a monitor; on nearly full glass,
//   rain lands on drops already there.
// - Each drop is one actor: an St.Widget whose background image is one of the drop
//   shapes make-shapes.js writes (background-size: contain), turned and stretched; each
//   trail piece is one St.Widget showing its blue trail image. Trail pieces sit under
//   the drops, so the water layer's red is the water's depth and blue over red is a
//   trail. Actors are kept in pools and hidden when not in use, not made and destroyed,
//   and only changed where the change would show.
// - The cost: frames Shell drew a second on each monitor and the longest gap between
//   them (the stage's after-paint signal; the view's layout and refresh rate), the
//   primary monitor's frame clock (timeline ticks a second), and the JavaScript time a
//   step. Taking it all down leaves nothing behind, naming anything new it finds.
// Merges here stretch a drop along its own axes, not toward the drop it took (one actor
// can't shear); the cost is the same.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/* ---------- the glass shader, as in design/rain.html ---------- */
const GARDEN_DECLARATIONS = `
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
  float blur = mix(0.07, 0.03, sharp);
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
  float tx = s.x / 0.23;
  float tcell = floor(tx);
  float th = ed_hash(vec2(tcell, 5.0) + o);
  float trunk = (1.0 - smoothstep(0.02, 0.02 + blur * 3.0, abs(fract(tx) - 0.3 - 0.4 * th) * 0.23)) *
                step(th, 0.55) * smoothstep(farTop + 0.12, farTop + 0.3, s.y) * (1.0 - lawn);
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
      col += u_glint * disc * b * step(h, 0.32) * (0.25 + 0.75 * max(trees, shrub)) * 0.2;
    }
  }
  return col;
}
`;
const GLASS_PART = `
uniform vec2 u_size;        // this monitor's size, in pixels
uniform vec2 u_origin;      // where it sits in the canvas, in pixels
uniform float u_px;         // pixels per logical pixel
uniform float u_unit;       // pixels per simulation unit
uniform vec3 u_fog_col;     // the fog's colour at this time of day
uniform float u_fog;        // how fogged the glass is, 0 to 1
uniform float u_grain_seed; // changes a few times a second
uniform float u_level;      // overall brightness
uniform float u_debug;      // 0 the picture, 1 the water layer

const float ED_DEPTH = 0.42;    // the water layer's depth at a drop's edge (its sprites')
const float ED_LENS = 0.30;     // how wide a drop sees, in canvas heights from its middle

float ed_depth(vec2 uv) {
  return texture2D(cogl_sampler0, uv).r;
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
  float f = u_fog * fog * (0.75 + 0.5 * ed_fbm(q / 240.0 + o)) * (0.85 + 0.3 * s.y);
  f = clamp(f, 0.0, 1.0) * (1.0 - clear);
  vec3 col = ed_garden(s, max(1.0 - fog, 0.3 * clear));
  col = mix(col, u_fog_col, f * 0.6);
  col += (ed_hash(floor(q * u_px) + o) - 0.5) * 0.035 * f;

  // A drop is a small lens. Its depth rises from its edge to its middle; rho runs from
  // 0 in the middle to 1 at the edge, and the slope points inward. So the view through
  // it reaches further out the nearer the edge, on the far side: the garden wide, upside
  // down (the sky at its bottom) and sharper, a little brighter, darker at the rim where
  // the water bends the light away.
  float water = smoothstep(ED_DEPTH - 0.015, ED_DEPTH + 0.025, depth);
  if (water > 0.0) {
    vec2 d = vec2(max(0.6 * u_unit, 1.0)) / u_size;
    vec2 slope = vec2(ed_depth(wuv + vec2(d.x, 0.0)) - ed_depth(wuv - vec2(d.x, 0.0)),
                      ed_depth(wuv + vec2(0.0, d.y)) - ed_depth(wuv - vec2(0.0, d.y)));
    float rho = sqrt(1.0 - clamp((depth - ED_DEPTH) / (1.0 - ED_DEPTH), 0.0, 1.0));
    vec2 inward = slope / max(length(slope), 0.0001);
    vec3 dcol = ed_garden(s + inward * rho * ED_LENS, 1.0) * 1.12;
    dcol *= 1.0 - 0.6 * smoothstep(0.6, 0.98, rho);
    col = mix(col, dcol, water);
  }

  if (u_debug > 0.5)
    col = vec3(depth) + vec3(0.15, 0.35, 0.95) * clear * (1.0 - depth) * 0.8;
  return col;
}

// Grain, so gradients don't band on 8-bit panels, and the window's edges in shadow.
vec3 ed_finish(vec3 col, vec2 p) {
  float n = ed_hash(floor(p) + u_grain_seed);
  vec3 ov = mix(2.0 * col * n, 1.0 - 2.0 * (1.0 - col) * (1.0 - n), step(0.5, col));
  col = mix(col, ov, 0.05);
  vec2 c = (p + u_origin) / u_canvas;
  float v = length((c - 0.5) * 2.0) / 1.41421;
  return col * (1.0 - 0.4 * clamp((v - 0.5) / 0.5, 0.0, 1.0)) * (u_debug > 0.5 ? 1.0 : u_level);
}
`;
const GLASS_CODE = `
vec2 p = cogl_tex_coord_in[0].xy * u_size;   // this monitor's pixels
vec3 col = ed_glass((p + u_origin) / u_px, cogl_tex_coord_in[0].xy, 1.0);
cogl_color_out = vec4(ed_finish(col, p), 1.0);
`;

// The study's overcast day.
const DAY = {
    u_sky: '#d5ddd9', u_sky_hi: '#b6c4c2', u_leaf: '#244a2a', u_leaf_hi: '#5e8e47',
    u_lawn: '#4b7b37', u_glint: '#f4f7ec', u_fog_col: '#bfcbc5',
};
const FOG = 0.65;     // "Fogged"
const LEVEL = 0.75;   // 75 % brightness
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/* ---------- the simulation, as in design/rain.html ---------- */
const UNIT_H = 800;              // the primary monitor's height, in units
const SIM_GAP = 1 / 30 - 0.004;  // the simulation steps 30 times a second
const DROPS_A_MONITOR = 375;
const RUNNING_A_MONITOR = 20;    // drops running at once; others wait, growing
const TRAILS_A_MONITOR = 200;
const SHAPES = 8;                // drop-0 to drop-7 cling; drop-8 runs; drop-9 is a trail
const SPREAD = 0.06;
const SETTLE = 0.16;
const FOG_RETURN = 24;
const TRAIL_STEP = 18;
const PREWARM = 20;              // seconds of rain before the first frame
const GRID = 48;
const CREEP = 2.2;
const FULL = 0.9;                // past this share of the budget, rain lands on drops
const RUN_SLOW = 1.5;            // below this many times the running size, merges slow a runner
const RUN_CRIT = 3;              // from this many times, a runner is at its critical speed
const BASE = 64;                 // the actors' own size, logical pixels
const EDGE = 0.5;                // a drop's edge in its image, in half-images

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const radiusOf = m => Math.sqrt(m) * 1.35;
const cellKey = (i, j) => i * 100003 + j;
const within = (mon, x, y) => x >= mon.x && x < mon.x + mon.w && y >= mon.y && y < mon.y + mon.h;

function gridOf(items) {
    const grid = new Map();
    for (const it of items) {
        const k = cellKey(Math.floor(it.x / GRID), Math.floor(it.y / GRID));
        let list = grid.get(k);
        if (!list) {
            list = [];
            grid.set(k, list);
        }
        list.push(it);
    }
    return grid;
}

class Sim {
    // monitors: rectangles in units, from the canvas's top-left.
    constructor(monitors, height) {
        this.monitors = monitors.map(m => ({...m, here: [], running: 0}));
        this.height = height;
        this.area = monitors.reduce((a, m) => a + m.w * m.h, 0);
        this.drops = [];
        this.trails = [];
        this.rain = 12;
        this.runMass = 40;
        this.rainDue = 0;
        this.resetCounts();
    }

    resetCounts() {
        this.merges = 0;
        this.runs = 0;
        this.kicks = 0;
        this.drips = 0;
        this.dried = 0;
        this.landed = 0;
    }

    monitorOf(x, y) {
        return this.monitors.find(mon => within(mon, x, y));
    }

    add(x, y, m) {
        const d = {
            x, y, m, age: 0, shape: Math.floor(Math.random() * SHAPES), turn: Math.random() * 360,
            stretch: 0.85 + Math.random() * 0.3, running: false, vy: 0, stall: 0,
            sinceBead: 0, tx: x, ty: y, squash: 0, squashAge: 1, dry: false, dead: false,
        };
        this.drops.push(d);
        return d;
    }

    startRun(d) {
        const mon = this.monitorOf(d.x, d.y);
        if (mon && mon.running >= RUNNING_A_MONITOR)
            return false;   // it waits its turn
        if (mon)
            mon.running++;
        d.running = true;
        d.vy = 0;
        d.stall = 0;
        d.tx = d.x;
        d.ty = d.y;
        d.sinceBead = 0;
        this.runs++;
        return true;
    }

    // How much a runner still slows and wavers: 1 below RUN_SLOW times the running size,
    // 0 from RUN_CRIT times (critical speed), easing between.
    slowing(m) {
        return 1 - clamp((m / this.runMass - RUN_SLOW) / (RUN_CRIT - RUN_SLOW), 0, 1);
    }

    knock(d, hit) {
        const runM = this.runMass;
        if (hit && !d.running && d.m > 0.7 * runM &&
            Math.random() < 0.3 + 0.5 * clamp((d.m / runM - 0.7) / 0.6, 0, 1) && this.startRun(d))
            this.kicks++;
    }

    // On nearly full glass, rain lands more and more often on a drop already there.
    spatter() {
        let pick = Math.random() * this.area, mon = this.monitors[0];
        for (const m of this.monitors) {
            pick -= m.w * m.h;
            if (pick <= 0) {
                mon = m;
                break;
            }
        }
        const m = 2.5 + 24 * Math.random() ** 2.2;
        const full = clamp((mon.here.length / DROPS_A_MONITOR - FULL) / (1 - FULL), 0, 1);
        if (mon.here.length && Math.random() < full) {
            const d = mon.here[Math.floor(Math.random() * mon.here.length)];
            if (!d.dead && !d.dry) {
                d.m += m;
                d.squash = Math.min(0.55, d.squash + 0.2);
                d.squashAge = 0;
                this.landed++;
                this.knock(d, true);
                return;
            }
        }
        const x = mon.x + Math.random() * mon.w, y = mon.y + Math.random() * mon.h;
        this.add(x, y, m);
        const r = radiusOf(m);
        const bits = Math.floor(Math.random() * 4.5);
        for (let i = 0; i < bits; i++) {
            const a = Math.random() * Math.PI * 2, dist = r * (1.4 + Math.random() * 2.4);
            this.add(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 0.25 + Math.random() * 1.6);
        }
    }

    step(dt) {
        const runM = this.runMass;
        this.rainDue += dt * this.rain * this.area / (UNIT_H * UNIT_H);
        for (; this.rainDue >= 1; this.rainDue--)
            this.spatter();

        for (const d of this.drops) {
            if (d.dead)
                continue;
            d.age += dt;
            d.squashAge += dt;
            if (d.dry) {
                d.m -= dt * Math.max(4, d.m * 3);
                if (d.m < 0.2) {
                    d.dead = true;
                    this.dried++;
                }
                continue;
            }
            if (!d.running) {
                d.y += dt * CREEP * clamp((d.m / runM - 0.6) / 0.4, 0, 1);
                if (d.m > runM && Math.random() < dt * 0.45 * (d.m / runM - 1) ** 1.3)
                    this.startRun(d);
            }
            if (d.running) {
                // Straight down, faster the heavier, up to its critical speed; small ones
                // catch now and then. Only a drop it meets moves it sideways.
                const s = this.slowing(d.m);
                if (d.stall > 0) {
                    d.stall -= dt;
                    d.vy *= 0.5;
                } else {
                    const top = 16 + 34 * clamp((d.m - 0.5 * runM) / (RUN_CRIT * runM - 0.5 * runM), 0, 1);
                    d.vy += (top - d.vy) * Math.min(1, dt * 3);
                    if (Math.random() < dt * 0.4 * s)
                        d.stall = 0.15 + Math.random() * 0.6;
                }
                const dy = d.vy * dt;
                d.y += dy;
                const fast = clamp(d.vy / 40, 0, 1);
                d.sinceBead += dy * s;   // at critical speed, no beads: it sweeps its path
                if (d.sinceBead > (5 + Math.random() * 8) / (0.6 + 0.8 * fast)) {
                    d.sinceBead = 0;
                    const b = Math.min(d.m * 0.04, 1.4) + 0.15 * Math.random();
                    d.m -= b;
                    const r = radiusOf(d.m);
                    this.add(d.x + (Math.random() - 0.5) * r * 0.8, d.y - r * 1.1, b);
                    this.drips++;
                }
                // Upright pieces: after a merge moved it, the next starts at its new place.
                if (Math.abs(d.y - d.ty) > TRAIL_STEP || Math.abs(d.x - d.tx) > 0.5) {
                    this.trails.push({x0: d.tx, y0: d.ty, x1: d.tx, y1: d.y, w: radiusOf(d.m) * (1 - 0.2 * s), life: 1});
                    d.tx = d.x;
                    d.ty = d.y;
                }
                if (d.m < 0.45 * runM) {
                    d.running = false;
                    d.vy = 0;
                    d.age = Math.min(d.age, 0.2);
                }
                if (d.y - radiusOf(d.m) > this.height)
                    d.dead = true;
            }
        }

        this._merge(gridOf(this.drops));

        // Within budget: the oldest small drops dry up first, then the oldest of any.
        // Each monitor keeps its clinging drops and its count of running ones.
        for (const mon of this.monitors) {
            mon.here = [];
            mon.running = 0;
        }
        for (const d of this.drops) {
            if (d.dead || d.dry)
                continue;
            const mon = this.monitorOf(d.x, d.y);
            if (!mon)
                continue;
            if (d.running)
                mon.running++;
            else
                mon.here.push(d);
        }
        for (const mon of this.monitors) {
            let over = mon.here.length + mon.running - DROPS_A_MONITOR;
            for (const small of [true, false]) {
                for (const d of mon.here) {
                    if (over <= 0)
                        break;
                    if (d.dry || (small && d.m > runM * 0.25))
                        continue;
                    d.dry = true;
                    over--;
                }
            }
            mon.here = mon.here.filter(d => !d.dry);
        }

        for (const tr of this.trails)
            tr.life -= dt / FOG_RETURN;
        this.trails = this.trails.filter(tr => tr.life > 0);
        for (const mon of this.monitors) {
            const here = this.trails.filter(tr => within(mon, tr.x1, tr.y1));
            for (let i = 0; i < here.length - TRAILS_A_MONITOR; i++)
                here[i].life = 0;
        }
        this.trails = this.trails.filter(tr => tr.life > 0);
        this.drops = this.drops.filter(d => !d.dead);
    }

    _merge(grid) {
        for (const d of this.drops) {
            if (d.dead)
                continue;
            const ci = Math.floor(d.x / GRID), cj = Math.floor(d.y / GRID);
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    for (const o of grid.get(cellKey(ci + i, cj + j)) ?? []) {
                        if (o === d || o.dead || d.dead)
                            continue;
                        const ra = radiusOf(d.m), rb = radiusOf(o.m);
                        const dist = Math.hypot(d.x - o.x, d.y - o.y);
                        let sweep = 0;   // a runner at speed takes in a wider band
                        if (d.running || o.running)
                            sweep = 0.25 * (1 - this.slowing(d.running ? d.m : o.m));
                        if (dist > (0.8 + sweep) * (ra + rb))
                            continue;
                        let keep = d, gone = o;
                        if (d.running !== o.running ? o.running : o.m > d.m)
                            [keep, gone] = [o, d];
                        const m = keep.m + gone.m;
                        const hit = Math.min(keep.age, gone.age) < 0.12 && Math.max(keep.age, gone.age) > 0.5;
                        // A small runner slows by its share of the water, moves a little
                        // toward it and stretches; that fades with size, and at critical
                        // speed it keeps its speed and course.
                        let pulse = 1;
                        if (keep.running) {
                            const s = this.slowing(m);   // by its size after the merge
                            keep.x = (keep.x * keep.m + gone.x * gone.m * 0.5 * s) / (keep.m + gone.m * 0.5 * s);
                            keep.vy *= 1 - s * (gone.m / m);
                            pulse = 0.5 * s;
                        } else {
                            keep.x = (keep.x * keep.m + gone.x * gone.m) / m;
                            keep.y = (keep.y * keep.m + gone.y * gone.m) / m;
                        }
                        keep.squash = pulse * Math.min(0.55, (dist + rb) / Math.max(radiusOf(m), 0.5) * 0.35);
                        keep.squashAge = 0;
                        keep.m = m;
                        keep.dry = false;
                        gone.dead = true;
                        this.merges++;
                        this.knock(keep, hit);
                    }
                }
            }
        }
    }
}

/* ---------- one monitor's water layer ---------- */
class Water {
    // k: logical pixels a unit; origin: the monitor's place in the canvas, in pixels.
    constructor({monitor, index, canvas, k, seed, parent, createShaderEffect, shapesDir}) {
        this.monitor = monitor;
        this.k = k;
        this.origin = [monitor.x - canvas.x, monitor.y - canvas.y];
        this.shapesDir = shapesDir;
        this.box = new St.Widget({
            name: `rain-spike-${index}`, x: monitor.x, y: monitor.y,
            width: monitor.width, height: monitor.height, clip_to_allocation: true,
            style: 'background-color: black;',
        });
        // For the cleanup check: set when the box is really destroyed.
        this.destroyed = false;
        this.box.connect('destroy', () => {
            this.destroyed = true;
        });
        // The layer the shader replaces needs a background of its own (see compat.js).
        this.layer = new St.Widget({
            width: monitor.width, height: monitor.height,
            style: 'background-color: rgba(0, 0, 0, 0.004);',
        });
        this.trailBox = new St.Widget();
        this.dropBox = new St.Widget();
        this.layer.add_child(this.trailBox);
        this.layer.add_child(this.dropBox);

        this.effect = createShaderEffect('RainSpike', GARDEN_DECLARATIONS + GLASS_PART, GLASS_CODE);
        const set = (name, v) => this.effect.setUniform(name, v);
        set('u_size', [monitor.width, monitor.height]);
        set('u_origin', this.origin);
        set('u_canvas', [canvas.width, canvas.height]);
        set('u_px', [1]);
        set('u_unit', [k]);
        set('u_seed', [seed]);
        for (const [name, hex] of Object.entries(DAY))
            set(name, rgb(hex));
        set('u_moon', [0]);
        set('u_fog', [FOG]);
        set('u_level', [LEVEL]);
        set('u_debug', [0]);
        set('u_time', [0]);
        set('u_grain_seed', [0]);
        this.layer.add_effect(this.effect);
        this.box.add_child(this.layer);
        parent.add_child(this.box);

        // Actors in use, by drop or trail piece; idle ones, by drop shape.
        this.live = new Map();
        this.liveTrails = new Map();
        this.idle = Array.from({length: SHAPES + 1}, () => []);
        this.idleTrails = [];
        this.made = 0;
        this.shown = {drops: 0, trails: 0};
    }

    _take(shape) {
        let a = this.idle[shape].pop();
        if (!a) {
            a = new St.Widget({
                width: BASE, height: BASE, pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
                style: `background-image: url("${this.shapesDir}/drop-${shape}.png"); background-size: contain;`,
            });
            this.dropBox.add_child(a);
            this.made++;
        }
        a.show();
        return {actor: a, shape, last: []};
    }

    _takeTrail() {
        let a = this.idleTrails.pop();
        if (!a) {
            // drop-9: blue, clear all through its middle, soft at its sides and ends.
            a = new St.Widget({
                width: BASE, height: BASE, pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
                style: `background-image: url("${this.shapesDir}/drop-${SHAPES + 1}.png"); background-size: contain;`,
            });
            this.trailBox.add_child(a);
            this.made++;
        }
        a.show();
        return {actor: a, last: []};
    }

    // Sets an actor's place, scale and turn, only where the change would show: a tenth
    // of a pixel, 2 % of its size, a degree. Clutter turns an actor before scaling it,
    // so it stretches along its parent's axes, not its own (clutter-actor.c,
    // clutter_actor_real_apply_transform: rotate, then scale, at 50.0 and 51.0); trail
    // pieces stay upright for that reason, and a drop's stretch is upright too.
    static _apply(entry, x, y, sx, sy, turn) {
        const l = entry.last;
        if (l.length && Math.abs(x - l[0]) < 0.1 && Math.abs(y - l[1]) < 0.1 &&
            Math.abs(sx / l[2] - 1) < 0.02 && Math.abs(sy / l[3] - 1) < 0.02 && Math.abs(turn - l[4]) < 1)
            return;
        const a = entry.actor;
        a.set_position(x - BASE / 2, y - BASE / 2);
        a.set_scale(sx, sy);
        a.rotation_angle_z = turn;
        entry.last = [x, y, sx, sy, turn];
    }

    sync(sim) {
        const k = this.k, [ox, oy] = this.origin, w = this.monitor.width, h = this.monitor.height;
        const inside = (x, y, r) => x + r > 0 && x - r < w && y + r > 0 && y - r < h;

        const seenTrails = new Set();
        for (const tr of sim.trails) {
            const x0 = tr.x0 * k - ox, y0 = tr.y0 * k - oy, x1 = tr.x1 * k - ox, y1 = tr.y1 * k - oy;
            // The fog closes in from the trail's sides, in steps of a sixteenth of its
            // width, so each piece changes a few times over FOG_RETURN, not every frame.
            const narrow = Math.sqrt(Math.ceil(tr.life * 16) / 16);
            const len = Math.hypot(x1 - x0, y1 - y0), tw = tr.w * k;
            const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
            if (!inside(mx, my, len + tw))
                continue;
            let e = this.liveTrails.get(tr);
            if (!e) {
                e = this._takeTrail();
                this.liveTrails.set(tr, e);
            }
            seenTrails.add(tr);
            Water._apply(e, mx, my, (2 * tw * narrow) / BASE, (len + 1.2 * tw) / BASE, 0);
        }
        for (const [tr, e] of this.liveTrails) {
            if (!seenTrails.has(tr)) {
                e.actor.hide();
                this.idleTrails.push(e.actor);
                this.liveTrails.delete(tr);
            }
        }

        const seen = new Set();
        for (const d of sim.drops) {
            const spread = 1 + 0.45 * Math.exp(-d.age / SPREAD);
            const half = radiusOf(d.m) * spread * k / EDGE;
            const x = d.x * k - ox, y = d.y * k - oy;
            if (!inside(x, y, half * 1.6))
                continue;
            const shape = d.running ? SHAPES : d.shape;
            let e = this.live.get(d);
            if (e && e.shape !== shape) {   // it began to run, or stopped: another image
                e.actor.hide();
                this.idle[e.shape].push(e.actor);
                e = null;
            }
            if (!e) {
                e = this._take(shape);
                this.live.set(d, e);
            }
            seen.add(d);
            const s = (2 * half) / BASE;
            const squash = 1 + d.squash * Math.exp(-d.squashAge / SETTLE);
            if (d.running) {
                const sy = 1 + 0.4 * clamp(d.vy / 40, 0, 1);
                Water._apply(e, x, y, s / Math.sqrt(sy), s * sy, 0);
            } else {
                const sag = 1 + 0.12 * clamp(d.m / sim.runMass, 0, 1);
                Water._apply(e, x, y, s * d.stretch * squash, s / d.stretch * sag / Math.sqrt(squash), d.turn);
            }
        }
        for (const [d, e] of this.live) {
            if (!seen.has(d)) {
                e.actor.hide();
                this.idle[e.shape].push(e.actor);
                this.live.delete(d);
            }
        }
        this.shown = {drops: seen.size, trails: seenTrails.size};
    }

    frame(t) {
        this.effect.setUniform('u_time', [t]);
        this.effect.setUniform('u_grain_seed', [Math.floor(t / 0.2) % 97]);
        this.effect.queue_repaint();
    }

    destroy() {
        this.layer.remove_effect(this.effect);
        this.box.destroy();
        this.live.clear();
        this.liveTrails.clear();
    }
}

/* ---------- the bench ---------- */
// start() covers every monitor; setStage() changes the rain and how easily drops run;
// after resetCounters() and a wait, report() logs what it measured; stop() takes it all
// down. With modal, it takes the keyboard and pointer (Main.pushModal, Shell 50.0 and
// 51.0) and calls onInput on any key or click.
export class Bench {
    constructor({createShaderEffect, say, shapesDir, modal = false, onInput = null}) {
        this._createShaderEffect = createShaderEffect;
        this._say = say;
        this._shapesDir = shapesDir;
        this._modal = modal;
        this._onInput = onInput;
    }

    start() {
        const layout = Main.layoutManager;
        const monitors = layout.monitors;
        const primary = monitors[layout.primaryIndex] ?? monitors[0];
        const canvas = {
            x: Math.min(...monitors.map(m => m.x)),
            y: Math.min(...monitors.map(m => m.y)),
        };
        canvas.width = Math.max(...monitors.map(m => m.x + m.width)) - canvas.x;
        canvas.height = Math.max(...monitors.map(m => m.y + m.height)) - canvas.y;
        const k = primary.height / UNIT_H;   // logical pixels a unit

        this._say(`hardware accelerated: ${global.backend.is_rendering_hardware_accelerated()}`);
        this._say(`monitors: ${monitors.map(m => `${m.width}x${m.height}+${m.x}+${m.y} (scale ${m.geometry_scale})`).join(', ')}; ` +
            `${k.toFixed(2)} px a unit; at most ${DROPS_A_MONITOR} drops and ${TRAILS_A_MONITOR} trail pieces a monitor`);

        this._uiGroup = layout.uiGroup;
        this._before = new Set(this._uiGroup.get_children());
        this._root = new St.Widget({
            name: 'rain-spike', reactive: true,
            x: canvas.x, y: canvas.y, width: canvas.width, height: canvas.height,
        });
        this._uiGroup.add_child(this._root);

        this._sim = new Sim(monitors.map(m => ({
            x: (m.x - canvas.x) / k, y: (m.y - canvas.y) / k, w: m.width / k, h: m.height / k,
        })), canvas.height / k);
        const t0 = GLib.get_monotonic_time();
        for (let i = 0; i < PREWARM * 30; i++)
            this._sim.step(1 / 30);
        this._say(`${PREWARM} s of rain simulated before the start, in ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(0)} ms`);

        const seed = Math.random();
        // Monitors relative to the root, which sits at the canvas's top-left.
        this._waters = monitors.map((m, index) => new Water({
            monitor: {...m, x: m.x - canvas.x, y: m.y - canvas.y, width: m.width, height: m.height},
            index, canvas: {x: 0, y: 0, width: canvas.width, height: canvas.height}, k, seed,
            parent: this._root, createShaderEffect: this._createShaderEffect, shapesDir: this._shapesDir,
        }));
        const primaryWater = this._waters[layout.primaryIndex] ?? this._waters[0];

        if (this._modal) {
            this._grab = Main.pushModal(this._root);
            const stop = () => {
                this._onInput?.();
                return Clutter.EVENT_STOP;
            };
            this._root.connect('key-press-event', stop);
            this._root.connect('button-press-event', stop);
        }

        // Frames each monitor drew: after-paint comes once a view.
        this._began = GLib.get_monotonic_time();
        this._views = new Map();
        this._paintId = global.stage.connect('after-paint', (_stage, view) => {
            const now = GLib.get_monotonic_time();
            let v = this._views.get(view);
            if (!v) {
                v = {count: 0, last: 0, gap: 0};
                this._views.set(view, v);
            }
            if (v.last) {
                v.gap = Math.max(v.gap, now - v.last);
                // A long wait between frames is named with when it ended, to find its cause.
                if (now - v.last > 200000) {
                    this._say(`long gap: ${((now - v.last) / 1000).toFixed(0)} ms, ending ` +
                        `${((now - this._began) / 1e6).toFixed(1)} s after the start`);
                }
            }
            v.last = now;
            v.count++;
        });

        this.resetCounters();
        const began = GLib.get_monotonic_time() / 1e6;
        let last = began;
        this._timeline = new Clutter.Timeline({actor: primaryWater.layer, duration: 1000, repeat_count: -1});
        this._frameId = this._timeline.connect('new-frame', () => {
            this._ticks++;
            const now = GLib.get_monotonic_time() / 1e6;
            if (now - last < SIM_GAP)
                return;
            const tStep = GLib.get_monotonic_time();
            this._sim.step(Math.min(now - last, 0.1));
            this._simTotal += (GLib.get_monotonic_time() - tStep) / 1000;
            for (const w of this._waters) {
                w.sync(this._sim);
                w.frame(now - began);
            }
            last = now;
            const ms = (GLib.get_monotonic_time() - tStep) / 1000;
            this._jsTotal += ms;
            this._jsMax = Math.max(this._jsMax, ms);
            this._steps++;
        });
        this._timeline.start();
    }

    // The rain (spatters a second per 800 × 800 units) and the size past which drops
    // may run (units²), as the study's "Rain" and "Drops run".
    setStage({rain, runMass}) {
        this._sim.rain = rain;
        this._sim.runMass = runMass;
    }

    resetCounters() {
        this._start = GLib.get_monotonic_time();
        this._ticks = 0;
        this._steps = 0;
        this._jsTotal = 0;
        this._jsMax = 0;
        this._simTotal = 0;
        this._sim.resetCounts();
        this._views.clear();
    }

    report(label) {
        const seconds = (GLib.get_monotonic_time() - this._start) / 1e6;
        const sim = this._sim;
        const running = sim.drops.filter(d => d.running).length;
        const most = key => Math.max(...this._waters.map(w => w.shown[key]));
        const made = this._waters.reduce((n, w) => n + w.made, 0);
        this._say(`${label}: busiest monitor ${most('drops')} drop and ${most('trails')} trail actors ` +
            `(${made} made in all); ${running} running; ` +
            `JS ${(this._jsTotal / Math.max(this._steps, 1)).toFixed(2)} ms a step (most ${this._jsMax.toFixed(1)}; ` +
            `simulation ${(this._simTotal / Math.max(this._steps, 1)).toFixed(2)}), ` +
            `${(this._ticks / seconds).toFixed(1)} ticks a second; ` +
            `${sim.merges} merges, ${sim.runs} runs (${sim.kicks} knocked loose), ${sim.landed} landed on drops, ` +
            `${sim.drips} beads, ${sim.dried} dried`);
        for (const [view, v] of this._views) {
            // get_layout() has no out annotation, so it fills a rectangle passed in.
            const r = new Mtk.Rectangle();
            view.get_layout(r);
            this._say(`  monitor at ${r.x},${r.y} (${r.width}x${r.height}, ${view.get_refresh_rate().toFixed(0)} Hz): ` +
                `${(v.count / seconds).toFixed(1)} frames drawn a second, longest gap ${(v.gap / 1000).toFixed(0)} ms`);
        }
    }

    // Take it all down, then name anything new left in uiGroup (Shell's own or ours).
    // Each part is checked, so this also cleans up after a start() that failed midway.
    stop() {
        if (this._timeline) {
            this._timeline.disconnect(this._frameId);
            this._timeline.stop();
            this._timeline = null;
        }
        if (this._paintId) {
            global.stage.disconnect(this._paintId);
            this._paintId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        const waters = this._waters ?? [];
        for (const w of waters)
            w.destroy();
        this._root?.destroy();
        this._root = null;
        if (!this._uiGroup)
            return;
        const now = this._uiGroup.get_children();
        this._say(`cleanup: water layers destroyed: ${waters.every(w => w.destroyed) ? 'all' : 'NOT ALL'}; ` +
            `uiGroup had ${this._before.size} children, has ${now.length}`);
        const describe = a => [a.constructor.name, a.name, a.style_class].filter(Boolean).join(' ');
        for (const a of now.filter(c => !this._before.has(c)))
            this._say(`cleanup: new in uiGroup since the start: ${describe(a)}`);
        this._waters = [];
        this._views?.clear();
        this._uiGroup = null;
    }
}
