// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decisions 11 and 12 ("Rain: ways to simulate the drops" in
// docs/research/gnome-shell-extension.md). Not shipped and not part of the tests. The
// shared part of the two runners: spike.js (a nested Shell, run.sh) and ext/extension.js
// (your own session, install.sh).
//
// It runs the rain study (design/rain.html) as the extension would, to measure it on two
// 4K screens:
// - The glass shader and the simulation are the study's own, taken from the page by
//   make-study.js, with the owner's third tuning (TUNE). The light is the overcast
//   day's, fixed: the cost is the same at any hour.
// - Each drop is one actor: an St.Widget whose background image is one of the shapes
//   make-shapes.js writes (background-size: contain), turned and stretched. Actors are
//   kept in pools and hidden when not in use, not made and destroyed, and only changed
//   where the change would show.
// - Every trail piece and smudge of a monitor is drawn by one actor under the drops
//   (Strokes), which gives Clutter one rectangle a piece, all from one image, so they're
//   drawn together. So the water layer's red is the water's depth and blue over red is
//   where the fog is cleared. (An actor each ran out of time at 400 pieces a monitor on
//   two 4K screens, 2026-12-21.)
// - A stage can fill each monitor up to a number of pieces with stand-ins: short marks at
//   random places that narrow over FILL_LIFE seconds and start again somewhere else.
// - The cost: frames Shell drew a second on each monitor and the longest gap between
//   them (the stage's after-paint signal; the view's layout and refresh rate), the
//   primary monitor's frame clock (timeline ticks a second), the JavaScript time a step,
//   and how many actors changed a step. Taking it all down leaves nothing behind, naming
//   anything new it finds.
// Merges here stretch a drop along its own axes, not toward the drop it took (one actor
// can't shear); the cost is the same.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/* ---------- what the study is set to ---------- */
// The owner's third tuning (2026-12-21), by the study's keys. A stage can change some.
const TUNE = {
    rain: 20, gusts: 0.5, drops: 375, size: 0.5, widest: 1.4, spread: 1,
    slips: 6, slipLen: 0.5, smudge: 0.5, smudgeFog: 11,
    runMass: 40, runners: 3, knock: 0.65, crit: 2.6, slowCross: 50, critCross: 3.5, veer: 0.9, beads: 1.45,
    trailWidth: 0.85, fogReturn: 30, trailSoft: 0.75, trailTaper: 0.3,
    fog: 0.56, fogUneven: 0.9, fogLow: 0.9, fogGrain: 0.03, fogDrops: 0,
    lens: 0.65, lensLight: 1.08, rim: 0.35, edge: 0.08, mist: 0.25, mistSize: 1.5,
    blur: 1.1, glints: 0.9, level: 0.62,
};
const SHADER_TUNING = {
    u_blur: 'blur', u_glints: 'glints', u_fog: 'fog', u_fog_uneven: 'fogUneven', u_fog_low: 'fogLow',
    u_fog_grain: 'fogGrain', u_fog_drops: 'fogDrops', u_lens: 'lens', u_lens_light: 'lensLight',
    u_rim: 'rim', u_edge: 'edge', u_mist: 'mist', u_mist_size: 'mistSize', u_level: 'level',
};
// The study's overcast day.
const DAY = {
    u_sky: '#d5ddd9', u_sky_hi: '#b6c4c2', u_leaf: '#244a2a', u_leaf_hi: '#5e8e47',
    u_lawn: '#4b7b37', u_glint: '#f4f7ec', u_fog_col: '#bfcbc5',
};
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

const SIM_GAP = 1 / 30 - 0.004;  // the simulation steps 30 times a second
// Seconds of rain before the first frame, so trails have reached their usual number.
const PREWARM = 60;
const FILL_LIFE = 11;            // seconds a stand-in lasts, as the study's smudges do
const BASE = 64;                 // the actors' own size, logical pixels
const EDGE = 0.5;                // a drop's edge in its image, in half-images
const CELL = 128;                // the sheet's cells, in its own pixels

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- every trail piece and smudge as one actor ---------- */
// The sheet of trail pieces and spots (sheet.png) as a texture. Cogl wants its colours multiplied
// by their alpha. Cogl.Texture2D.new_from_data: cogl/cogl/cogl-texture-2d.h, 50.0 and
// 51.0; the context as Shell's own screenshot.js gets it (50.0 and 51.0).
function loadSheet(path) {
    const image = GdkPixbuf.Pixbuf.new_from_file(path);
    const w = image.get_width(), h = image.get_height(), from = image.get_pixels(), stride = image.get_rowstride();
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = y * stride + x * 4, o = (y * w + x) * 4, a = from[i + 3];
            for (let c = 0; c < 3; c++)
                data[o + c] = Math.round(from[i + c] * a / 255);
            data[o + 3] = a;
        }
    }
    const context = global.stage.context.get_backend().get_cogl_context();
    return Cogl.Texture2D.new_from_data(context, w, h, Cogl.PixelFormat.RGBA_8888_PRE, w * 4, data);
}

// Draws upright pieces, each a cell of the sheet stretched over a rectangle: first the
// smudges, `strength` as clear as a trail, then the trail pieces. One Clutter call a
// piece: add_texture_rectangles() takes them all at once, but its introspection counts
// numbers as rectangles, so from JavaScript it would read past the end of the list
// (clutter/clutter/clutter-paint-node.c, 50.0 and 51.0).
const Strokes = GObject.registerClass(
class RainSpikeStrokes extends Clutter.Actor {
    _init(sheet, strength, params) {
        super._init(params);
        this._sheet = sheet;
        const list = alpha => ({
            boxes: [], cells: [], count: 0,
            color: new Cogl.Color({red: 255, green: 255, blue: 255, alpha: Math.round(255 * alpha)}),
        });
        this.smudges = list(strength);
        this.trails = list(1);
        this.paintMs = 0;
        // Each cell's corners in the sheet, half a pixel in, so neighbours don't show.
        const w = sheet.get_width(), h = sheet.get_height(), columns = w / CELL, rows = h / CELL;
        this._corners = Array.from({length: columns * rows}, (_, i) => {
            const c = i % columns, r = Math.floor(i / columns);
            return [c / columns + 0.5 / w, r / rows + 0.5 / h, (c + 1) / columns - 0.5 / w, (r + 1) / rows - 0.5 / h];
        });
    }

    begin() {
        this.smudges.count = this.trails.count = 0;
    }

    // A piece: a cell, its middle, and half its width and height, in pixels.
    add(list, cell, x, y, hw, hh) {
        const i = list.count++;
        list.boxes[i] ??= new Clutter.ActorBox();
        list.boxes[i].init(x - hw, y - hh, x + hw, y + hh);
        list.cells[i] = cell;
    }

    end() {
        this.queue_redraw();
    }

    vfunc_paint_node(root) {
        const t0 = GLib.get_monotonic_time();
        for (const {boxes, cells, count, color} of [this.smudges, this.trails]) {
            if (!count)
                continue;
            const node = Clutter.TextureNode.new(this._sheet, color,
                Clutter.ScalingFilter.LINEAR, Clutter.ScalingFilter.LINEAR);
            for (let i = 0; i < count; i++) {
                const c = this._corners[cells[i]];
                node.add_texture_rectangle(boxes[i], c[0], c[1], c[2], c[3]);
            }
            root.add_child(node);
        }
        this.paintMs += (GLib.get_monotonic_time() - t0) / 1000;
    }
});

/* ---------- one monitor's water layer ---------- */
class Water {
    // k: logical pixels a unit; the monitor's place is in the canvas, in pixels.
    constructor({monitor, index, canvas, k, seed, parent, createShaderEffect, study, sheet, shapesDir}) {
        this.monitor = monitor;
        this.k = k;
        this.study = study;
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
        // Laid out once: drops move by translation, which only redraws. Moving them by
        // position, or showing and hiding them, would lay out the box again and with it
        // every actor in it (clutter-actor.c, clutter_actor_real_queue_relayout, at 50.0
        // and 51.0); set_no_layout() keeps showing and hiding to the one actor (as Shell
        // does for its uiGroup, js/ui/layout.js at 50.0 and 51.0).
        this.strokes = new Strokes(sheet, TUNE.smudge, {width: monitor.width, height: monitor.height});
        this.dropBox = new St.Widget();
        this.dropBox.set_no_layout(true);
        this.layer.add_child(this.strokes);
        this.layer.add_child(this.dropBox);

        this.effect = createShaderEffect('RainSpike', study.GLASS_DECLARATIONS, study.GLASS_CODE);
        const set = (name, v) => this.effect.setUniform(name, v);
        set('u_size', [monitor.width, monitor.height]);
        set('u_origin', [monitor.x, monitor.y]);
        set('u_canvas', [canvas.width, canvas.height]);
        set('u_px', [1]);
        set('u_unit', [k]);
        set('u_seed', [seed]);
        for (const [name, hex] of Object.entries(DAY))
            set(name, rgb(hex));
        for (const [name, key] of Object.entries(SHADER_TUNING))
            set(name, [TUNE[key]]);
        set('u_moon', [0]);
        set('u_debug', [0]);
        set('u_time', [0]);
        set('u_grain_seed', [0]);
        this.layer.add_effect(this.effect);
        this.box.add_child(this.layer);
        parent.add_child(this.box);

        // Drop actors in use, by drop; idle ones, by image.
        this.live = new Map();
        this.idle = Array.from({length: study.SHAPES + 1}, () => []);
        this.fill = 0;     // fill up to this many trail pieces and smudges
        this.fills = [];
        this.made = 0;
        this.changes = 0;  // actors changed
        this.shown = {drops: 0, trails: 0, smudges: 0, fills: 0};
    }

    // An actor showing image `cell`, from the pool if it has one.
    _take(cell) {
        let a = this.idle[cell].pop();
        if (!a) {
            a = new St.Widget({
                x: -BASE / 2, y: -BASE / 2, width: BASE, height: BASE, pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
                style: `background-image: url("${this.shapesDir}/drop-${cell}.png"); background-size: contain;`,
            });
            this.dropBox.add_child(a);
            this.made++;
        }
        a.show();
        return {actor: a, cell, last: []};
    }

    _give(entry) {
        entry.actor.hide();
        this.idle[entry.cell].push(entry.actor);
    }

    // The actor for drop d, showing image `cell`: the one it has, or another from the
    // pool when it needs a different image.
    _entry(d, cell) {
        let e = this.live.get(d);
        if (e && e.cell !== cell) {
            this._give(e);
            e = null;
        }
        if (!e) {
            e = this._take(cell);
            this.live.set(d, e);
        }
        return e;
    }

    // Sets an actor's place, scale and turn, only where the change would show: a tenth
    // of a pixel, 2 % of its size, a degree. Clutter turns an actor before scaling it,
    // so it stretches along its parent's axes, not its own (clutter-actor.c,
    // clutter_actor_real_apply_transform: rotate, then scale, at 50.0 and 51.0).
    _apply(entry, x, y, sx, sy, turn) {
        const l = entry.last;
        if (l.length && Math.abs(x - l[0]) < 0.1 && Math.abs(y - l[1]) < 0.1 &&
            Math.abs(sx / l[2] - 1) < 0.02 && Math.abs(sy / l[3] - 1) < 0.02 && Math.abs(turn - l[4]) < 1)
            return;
        const a = entry.actor;
        a.set_translation(x, y, 0);
        a.set_scale(sx, sy);
        a.rotation_angle_z = turn;
        entry.last = [x, y, sx, sy, turn];
        this.changes++;
    }

    _inside(x, y, r) {
        return x + r > 0 && x - r < this.monitor.width && y + r > 0 && y - r < this.monitor.height;
    }

    sync() {
        this.strokes.begin();
        this._syncTrails();
        this._syncSmudges();
        this._syncFills();
        this.strokes.end();
        this._syncDrops();
    }

    // As the study's drawWater(), here and below. A trail's pieces, narrowing once along
    // all its length.
    _syncTrails() {
        const {study, k, strokes} = this, {TAPERS, sim} = study, ox = this.monitor.x, oy = this.monitor.y;
        const taper = TUNE.trailTaper;
        for (const tr of sim.trails) {
            const now = study.trailNow(tr), P = now.pieces;
            if (!P.length || now.width <= 0)
                continue;
            const T = P[0].top, H = P[P.length - 1].bottom;
            const wide = y => taper + (1 - taper) * clamp((y - T) / Math.max(H - T, 1e-3), 0, 1);
            for (let i = 0; i < P.length; i++) {
                const p = P[i], last = i === P.length - 1;
                const wb = wide(p.bottom), ratio = wide(p.top) / wb;
                const step = clamp(Math.round((ratio - taper) / (1 - taper) * (TAPERS - 1)), 0, TAPERS - 1);
                const x = p.x * k - ox, top = p.top * k - oy, bottom = (p.bottom + (last ? 0 : 0.5)) * k - oy;
                const half = (bottom - top) / 2, w = tr.w * k * now.width * wb;
                if (half < 0.25 || w < 0.3 || !this._inside(x, (top + bottom) / 2, half + w))
                    continue;
                strokes.add(strokes.trails, ((i === 0 ? 0 : 1) + (last ? 0 : 2)) * TAPERS + step,
                    x, (top + bottom) / 2, w, half);
            }
        }
        this.shown.trails = strokes.trails.count;
    }

    // Slides, one piece each, and spots.
    _syncSmudges() {
        const {study, k, strokes} = this, {sim} = study, ox = this.monitor.x, oy = this.monitor.y;
        for (const sl of sim.slides) {
            const now = study.trailNow(sl, TUNE.smudgeFog), P = now.pieces;
            if (!P.length || now.width <= 0)
                continue;
            const x = study.headOf(sl).x * k - ox, top = P[0].top * k - oy, bottom = P[P.length - 1].bottom * k - oy;
            const half = (bottom - top) / 2, w = sl.w * k * now.width;
            if (half >= 0.25 && w >= 0.3 && this._inside(x, (top + bottom) / 2, half + w))
                strokes.add(strokes.smudges, 0, x, (top + bottom) / 2, w, half);
        }
        for (const sp of sim.spots) {
            const x = sp.x * k - ox, y = sp.y * k - oy, half = sp.r * study.spotNow(sp) * k / EDGE;
            if (half >= 0.3 && this._inside(x, y, half))
                strokes.add(strokes.smudges, sp.cell, x, y, half, half);
        }
        this.shown.smudges = strokes.smudges.count;
    }

    // Stand-ins, up to this.fill pieces in all.
    _syncFills() {
        const {k, strokes} = this, time = this.study.sim.time;
        const wanted = Math.max(0, this.fill - this.shown.trails - this.shown.smudges);
        const place = age => ({
            x: Math.random() * this.monitor.width, y: Math.random() * this.monitor.height,
            w: (2 + 4 * Math.random()) * k, half: (4 + 10 * Math.random()) * k, born: time - age,
        });
        this.fills.length = Math.min(this.fills.length, wanted);
        // A new one starts at a random age, so they don't all narrow together.
        while (this.fills.length < wanted)
            this.fills.push(place(Math.random() * FILL_LIFE));
        for (const f of this.fills) {
            if (time - f.born >= FILL_LIFE)
                Object.assign(f, place(0));
            strokes.add(strokes.smudges, 0, f.x, f.y, f.w * Math.sqrt(1 - (time - f.born) / FILL_LIFE), f.half);
        }
        this.shown.fills = wanted;
    }

    _syncDrops() {
        const {study, k} = this, {SHAPES, sim} = study, ox = this.monitor.x, oy = this.monitor.y;
        const seen = new Set();
        for (const d of sim.drops) {
            const spread = 1 + TUNE.spread * Math.exp(-d.age / 0.06);
            const half = study.radiusOf(d.m) * spread * k / EDGE, long = study.longOf(d.m);
            const x = d.x * k - ox, y = d.y * k - oy;
            if (!this._inside(x, y, half * long * 1.6))
                continue;
            const e = this._entry(d, d.running ? SHAPES : d.shape);
            seen.add(d);
            const s = 2 * half / BASE;
            const squash = 1 + d.squash * Math.exp(-d.squashAge / study.SETTLE);
            if (d.running) {
                const sy = 1 + 0.4 * study.fastOf(d.vy);
                this._apply(e, x, y, s / Math.sqrt(sy), s * sy * long, 0);
            } else {
                const sag = (1 + 0.12 * clamp(d.m / TUNE.runMass, 0, 1)) * long;
                this._apply(e, x, y, s * d.stretch * squash, s / d.stretch * sag / Math.sqrt(squash), d.turn * 180 / Math.PI);
            }
        }
        for (const [d, e] of this.live) {
            if (!seen.has(d)) {
                this._give(e);
                this.live.delete(d);
            }
        }
        this.shown.drops = seen.size;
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
    }
}

/* ---------- the stages ---------- */
// tune: what the stage changes in TUNE; fill: fill each monitor with stand-ins up to this
// many trail pieces and smudges.
export const STAGES = [
    {name: 'tuned', label: 'as tuned, gusts and all', tune: {}, fill: 0},
    {name: 'gust', label: 'the hardest gust, held', tune: {gusts: 0, rain: 30, runners: 5}, fill: 0},
    {name: 'full', label: 'the hardest gust, filled to the cap of 800', tune: {gusts: 0, rain: 30, runners: 5}, fill: 800},
];

/* ---------- the bench ---------- */
// study: the module make-study.js writes. start() covers every monitor; setStage() sets
// one of STAGES; after resetCounters() and a wait, report() logs what it
// measured; stop() takes it all down. With modal, it takes the keyboard and pointer (Main.pushModal, Shell 50.0 and
// 51.0) and calls onInput on any key or click.
export class Bench {
    constructor({createShaderEffect, say, study, shapesDir, modal = false, onInput = null}) {
        this._createShaderEffect = createShaderEffect;
        this._say = say;
        this._tune = {...TUNE};
        this._study = {
            ...study, ...study.makeStudy(this._tune, {now: () => GLib.get_monotonic_time() / 1000}),
        };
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
        const k = primary.height / this._study.UNIT_H;   // logical pixels a unit

        this._say(`hardware accelerated: ${global.backend.is_rendering_hardware_accelerated()}`);
        this._say(`monitors: ${monitors.map(m => `${m.width}x${m.height}+${m.x}+${m.y} (scale ${m.geometry_scale})`).join(', ')}; ` +
            `${k.toFixed(2)} px a unit; at most ${TUNE.drops} drops a monitor, ${TUNE.runners} running`);

        this._uiGroup = layout.uiGroup;
        this._before = new Set(this._uiGroup.get_children());
        this._root = new St.Widget({
            name: 'rain-spike', reactive: true,
            x: canvas.x, y: canvas.y, width: canvas.width, height: canvas.height,
        });
        this._uiGroup.add_child(this._root);

        const box = m => ({x: m.x, y: m.y, w: m.width, h: m.height});
        this._study.simLayout(monitors.map(box), box(canvas), box(primary));
        const t0 = GLib.get_monotonic_time();
        for (let i = 0; i < PREWARM * 30; i++)
            this._study.simStep(1 / 30);
        this._say(`${PREWARM} s of rain simulated before the start, in ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(0)} ms`);

        const seed = Math.random();
        const sheet = loadSheet(GLib.build_filenamev([this._shapesDir, 'sheet.png']));
        // Monitors relative to the root, which sits at the canvas's top-left.
        this._waters = monitors.map((m, index) => new Water({
            monitor: {...m, x: m.x - canvas.x, y: m.y - canvas.y, width: m.width, height: m.height},
            index, canvas: {x: 0, y: 0, width: canvas.width, height: canvas.height}, k, seed,
            parent: this._root, createShaderEffect: this._createShaderEffect,
            study: this._study, sheet, shapesDir: this._shapesDir,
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
            this._study.simStep(Math.min(now - last, 0.1));
            this._simTotal += (GLib.get_monotonic_time() - tStep) / 1000;
            for (const w of this._waters) {
                w.sync();
                w.frame(now - began);
                this._pieces += (w.shown.trails + w.shown.smudges + w.shown.fills) / this._waters.length;
            }
            last = now;
            const ms = (GLib.get_monotonic_time() - tStep) / 1000;
            this._jsTotal += ms;
            this._jsMax = Math.max(this._jsMax, ms);
            this._steps++;
        });
        this._timeline.start();
    }

    // One of STAGES.
    setStage({tune, fill}) {
        Object.assign(this._tune, TUNE, tune);
        for (const w of this._waters)
            w.fill = fill;
    }

    resetCounters() {
        this._start = GLib.get_monotonic_time();
        this._ticks = 0;
        this._steps = 0;
        this._jsTotal = 0;
        this._jsMax = 0;
        this._simTotal = 0;
        this._pieces = 0;
        for (const w of this._waters)
            w.changes = w.strokes.paintMs = 0;
        this._views.clear();
    }

    report(label) {
        const seconds = (GLib.get_monotonic_time() - this._start) / 1e6;
        const steps = Math.max(this._steps, 1);
        const most = key => Math.max(...this._waters.map(w => w.shown[key]));
        const all = key => this._waters.reduce((n, w) => n + w[key], 0);
        this._say(`${label}: ${(this._pieces / steps).toFixed(0)} trail pieces and smudges a monitor on average; now, on the busiest, ` +
            `${most('drops')} drops, ${most('trails')} trail pieces, ${most('smudges')} smudges, ` +
            `${most('fills')} stand-ins (${all('made')} drop actors made in all); ` +
            `${(all('changes') / steps).toFixed(0)} actors changed a step on all monitors; ` +
            `JS ${(this._jsTotal / steps).toFixed(2)} ms a step (most ${this._jsMax.toFixed(1)}; ` +
            `simulation ${(this._simTotal / steps).toFixed(2)}) and ` +
            `${(this._waters.reduce((n, w) => n + w.strokes.paintMs, 0) / steps).toFixed(2)} ms painting pieces, ${(this._steps / seconds).toFixed(1)} steps and ` +
            `${(this._ticks / seconds).toFixed(1)} ticks a second`);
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
