// SPDX-License-Identifier: GPL-3.0-or-later
//
// One monitor's part of the Rain: the water layer, and the glass shader over it. The
// layer is never seen itself: the shader (shader.js) reads it and draws the garden, the
// fog and the drops from it. Its red is the water's depth, and blue over red is where the
// fog is cleared.
//
// How it's drawn was measured on two 4K screens (docs/research, "Rain", 2026-12-21):
// - Each drop is one actor showing a drop image. Actors are kept and hidden when not in
//   use, not made and destroyed, and changed only where the change would show.
// - One actor (Strokes) draws all the trail pieces and smudges under the drops. An actor
//   each ran out of time at 400 on each screen; this keeps 30 frames a second at 800.
// The images are made by tools/make-rain-images.js.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {createShaderEffect} from '../../lib/compat.js';
import {SHAPES, TAPERS, TURNS, SETTLE} from './drops.js';
import {SETTINGS, SHADER_SETTINGS} from './settings.js';
import {DECLARATIONS, CODE} from './shader.js';

const IMAGES = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('images');
const RUNNING = SHAPES;          // drop-8.png, after the clinging shapes
const EDGE = 0.5;                // a drop's edge in its image, in half-images
const BASE = 64;                 // a drop actor's own size, in logical pixels; scaled to fit
const CELL = 128;                // the sheet's cells, in its own pixels
const SPOTS = 4 * TAPERS;        // the sheet's first spot, after the trail pieces
const LAND = 0.06;               // seconds: a drop spreads on landing and pulls back

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The sheet of trail pieces and spots as a texture; Cogl multiplies its colours by their
// alpha. The Cogl context as Shell's own js/ui/screenshot.js gets it (50.0 and 51.0).
function loadSheet() {
    const image = GdkPixbuf.Pixbuf.new_from_file(IMAGES.get_child('sheet.png').get_path());
    const context = global.stage.context.get_backend().get_cogl_context();
    return Cogl.Texture2D.new_from_data(context, image.get_width(), image.get_height(),
        Cogl.PixelFormat.RGBA_8888, image.get_rowstride(), image.get_pixels());
}

// Draws upright pieces, each a cell of the sheet stretched over a rectangle: first the
// smudges, `strength` as clear as a trail, then the trail pieces. One Clutter call a
// piece: add_texture_rectangles() takes them all at once, but its introspection counts
// numbers as rectangles, so from JavaScript it would read past the end of the list
// (clutter/clutter/clutter-paint-node.c, 50.0 and 51.0).
const Strokes = GObject.registerClass(
class ElectricDreamsRainStrokes extends Clutter.Actor {
    _init(strength, params) {
        super._init(params);
        this._sheet = loadSheet();
        const list = alpha => ({
            boxes: [], cells: [], count: 0,
            color: new Cogl.Color({red: 255, green: 255, blue: 255, alpha: Math.round(255 * alpha)}),
        });
        this.smudges = list(strength);
        this.trails = list(1);
        // Each cell's corners in the sheet, half a pixel in, so neighbours don't show.
        const w = this._sheet.get_width(), h = this._sheet.get_height(), columns = w / CELL, rows = h / CELL;
        this._corners = Array.from({length: columns * rows}, (_, i) => {
            const c = i % columns, r = Math.floor(i / columns);
            return [c / columns + 0.5 / w, r / rows + 0.5 / h, (c + 1) / columns - 0.5 / w, (r + 1) / rows - 0.5 / h];
        });
    }

    begin() {
        this.smudges.count = this.trails.count = 0;
    }

    // A piece: a cell, its middle, and half its width and height, in pixels.
    add(list, cell, x, y, halfWidth, halfHeight) {
        const i = list.count++;
        list.boxes[i] ??= new Clutter.ActorBox();
        list.boxes[i].init(x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight);
        list.cells[i] = cell;
    }

    end() {
        this.queue_redraw();
    }

    vfunc_paint_node(root) {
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
    }
});

export class Water {
    /**
     * @param {object} params
     * @param {Clutter.Actor} params.actor - what to draw in; the water goes with it
     * @param {number} params.width - the monitor's, in logical pixels
     * @param {number} params.height - the same
     * @param {object} params.canvas - {width, height} of the whole picture
     * @param {object} params.place - {x, y}: where this monitor sits in it
     * @param {object} params.rain - from makeRain()
     * @param {number} params.seed - 0 to 1, the same on every monitor: which garden
     */
    constructor({actor, width, height, canvas, place, rain, seed}) {
        this._width = width;
        this._height = height;
        this._place = place;
        this._rain = rain;

        // The shader replaces what this draws; it needs to draw something. Clipped, so
        // drops over the edge don't make the shader's picture wider than the monitor.
        this._layer = new St.Widget({
            width, height, clip_to_allocation: true,
            style: 'background-color: rgba(0, 0, 0, 0.004);',
        });
        this._strokes = new Strokes(SETTINGS.smudge, {width, height});
        // Drops move by translation, which only redraws. Moving them by position, or
        // showing and hiding them, would lay out the box again and every actor in it
        // (clutter-actor.c, clutter_actor_real_queue_relayout, 50.0 and 51.0);
        // set_no_layout() keeps showing and hiding to the one actor.
        this._drops = new St.Widget();
        this._drops.set_no_layout(true);
        this._layer.add_child(this._strokes);
        this._layer.add_child(this._drops);

        this._effect = createShaderEffect('Rain', DECLARATIONS, CODE);
        this._set({
            u_size: [width, height],
            u_origin: [place.x, place.y],
            u_canvas: [canvas.width, canvas.height],
            u_px: [1],
            u_unit: [rain.unit],
            u_seed: [seed],
        });
        for (const [uniform, key] of Object.entries(SHADER_SETTINGS))
            this._set({[uniform]: [SETTINGS[key]]});
        this._layer.add_effect(this._effect);
        actor.add_child(this._layer);

        this._live = new Map();   // drop -> {actor, image, round, and how it was posed}
        this._round = 0;          // the drawing each was last in
        this._leave = (entry, d) => {   // for one that wasn't in this drawing
            if (entry.round !== this._round) {
                this._hide(entry);
                this._live.delete(d);
            }
        };
        this._idle = Array.from({length: SHAPES + 1}, () => []);   // hidden actors, by image
    }

    // Lets go of the actors; they're destroyed with the one they were added to.
    destroy() {
        this._live.clear();
        this._idle = [];
    }

    _set(uniforms) {
        for (const [name, values] of Object.entries(uniforms))
            this._effect.setUniform(name, values);
    }

    /** @param {object} light - from lightAt() */
    setLight(light) {
        this._set({
            u_sky: light.sky,
            u_sky_hi: light.skyHi,
            u_leaf: light.leaf,
            u_leaf_hi: light.leafHi,
            u_lawn: light.lawn,
            u_glint: light.glint,
            u_fog_col: light.fog,
            u_moon: [light.moon],
        });
    }

    /**
     * Shows the rain as it is now.
     *
     * @param {number} t - seconds of motion, for the garden
     * @param {number} grain - which grain pattern
     */
    draw(t, grain) {
        this._strokes.begin();
        this._drawSmudges();
        this._drawTrails();
        this._strokes.end();
        this._drawDrops();
        this._set({u_time: [t], u_grain_seed: [grain]});
        this._effect.queue_repaint();
    }

    // Whether anything within r of (x, y) shows on this monitor; all in its pixels.
    _inside(x, y, r) {
        return x + r > 0 && x - r < this._width && y + r > 0 && y - r < this._height;
    }

    // Each streak as one piece, narrowing toward its top, and each spot.
    _drawSmudges() {
        const rain = this._rain, strokes = this._strokes;
        const {unit, sim} = rain, {x: ox, y: oy} = this._place;
        for (const slide of sim.slides) {
            const {pieces, first, shows} = rain.trailNow(slide, SETTINGS.smudgeFog);
            if (!shows)
                continue;
            const head = rain.headOf(slide);
            const top = pieces[first].top * unit - oy, bottom = head.y1 * unit - oy;
            const x = head.x * unit - ox, half = (bottom - top) / 2, w = slide.w * unit * shows;
            if (half >= 0.25 && w >= 0.3 && this._inside(x, top + half, half + w))
                strokes.add(strokes.smudges, 0, x, top + half, w, half);
        }
        for (const spot of sim.spots) {
            const x = spot.x * unit - ox, y = spot.y * unit - oy, half = spot.r * rain.spotNow(spot) * unit / EDGE;
            if (half >= 0.3 && this._inside(x, y, half))
                strokes.add(strokes.smudges, SPOTS + spot.shape * TURNS + spot.turn, x, y, half, half);
        }
    }

    // A trail's pieces, joined end to end. It narrows once along all its length, from
    // trailTaper of its width at the top: each piece is as wide as the trail is at the
    // piece's bottom, with the image that narrows most nearly as the trail does there. Only
    // the trail's own two ends are soft.
    _drawTrails() {
        const rain = this._rain, strokes = this._strokes;
        const {unit, sim} = rain, {x: ox, y: oy} = this._place, taper = SETTINGS.trailTaper;
        for (const trail of sim.trails) {
            const {pieces, first, shows} = rain.trailNow(trail);
            if (!shows)
                continue;
            const last = pieces.length - 1;
            const start = pieces[first].top, length = Math.max(pieces[last].y1 - start, 1e-3);
            for (let i = first; i <= last; i++) {
                const piece = pieces[i];
                const topWidth = taper + (1 - taper) * clamp((piece.top - start) / length, 0, 1);
                const bottomWidth = taper + (1 - taper) * clamp((piece.y1 - start) / length, 0, 1);
                const step = clamp(Math.round((topWidth / bottomWidth - taper) / (1 - taper) * (TAPERS - 1)), 0, TAPERS - 1);
                // A joined piece reaches half a unit into the next, so no seam shows.
                const top = piece.top * unit - oy, bottom = (piece.y1 + (i === last ? 0 : 0.5)) * unit - oy;
                const x = piece.x * unit - ox, half = (bottom - top) / 2, w = trail.w * unit * shows * bottomWidth;
                if (half < 0.25 || w < 0.3 || !this._inside(x, top + half, half + w))
                    continue;
                strokes.add(strokes.trails, ((i === first ? 0 : 1) + (i === last ? 0 : 2)) * TAPERS + step, x, top + half, w, half);
            }
        }
    }

    _drawDrops() {
        const rain = this._rain, {unit, sim} = rain, {x: ox, y: oy} = this._place;
        this._round++;
        for (const d of sim.drops) {
            const spread = 1 + SETTINGS.spread * Math.exp(-d.age / LAND);
            const half = rain.radiusOf(d.m) * spread * unit / EDGE, long = rain.longOf(d.m);
            const x = d.x * unit - ox, y = d.y * unit - oy;
            if (!this._inside(x, y, half * long * 1.6))
                continue;
            const entry = this._show(d, d.running ? RUNNING : d.shape);
            entry.round = this._round;
            const s = 2 * half / BASE;
            if (d.running) {
                // Long when it's fast, round when it catches.
                const sy = 1 + 0.4 * rain.fastOf(d.vy);
                this._pose(entry, x, y, s / Math.sqrt(sy), s * sy * long, 0);
            } else {
                // Heavy ones hang a little; a merge stretches one for a moment.
                const sag = (1 + 0.12 * clamp(d.m / SETTINGS.runMass, 0, 1)) * long;
                const squash = 1 + d.squash * Math.exp(-d.squashAge / SETTLE);
                this._pose(entry, x, y, s * d.stretch * squash, s / d.stretch * sag / Math.sqrt(squash), d.turn * 180 / Math.PI);
            }
        }
        this._live.forEach(this._leave);
    }

    // The actor for a drop, showing the given image: the one it has, a hidden one, or new.
    _show(d, image) {
        let entry = this._live.get(d);
        if (entry?.image === image)
            return entry;
        if (entry)
            this._hide(entry);
        let actor = this._idle[image].pop();
        if (!actor) {
            const uri = IMAGES.get_child(`drop-${image}.png`).get_uri();
            actor = new St.Widget({
                x: -BASE / 2, y: -BASE / 2, width: BASE, height: BASE,
                pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
                style: `background-image: url("${uri}"); background-size: contain;`,
            });
            this._drops.add_child(actor);
        }
        actor.show();
        entry = {actor, image, round: 0, x: NaN, y: NaN, sx: NaN, sy: NaN, turn: NaN};
        this._live.set(d, entry);
        return entry;
    }

    _hide({actor, image}) {
        actor.hide();
        this._idle[image].push(actor);
    }

    // Places, scales and turns a drop's actor, only where the change would show: a tenth
    // of a pixel, 2 % of its size, a degree. Clutter turns an actor before scaling it, so
    // it stretches along the screen's axes, not its own (clutter-actor.c,
    // clutter_actor_real_apply_transform, 50.0 and 51.0).
    _pose(entry, x, y, sx, sy, turn) {
        // Compared this way round, a new actor's NaNs always count as a change.
        if (Math.abs(x - entry.x) < 0.1 && Math.abs(y - entry.y) < 0.1 && Math.abs(sx / entry.sx - 1) < 0.02 &&
            Math.abs(sy / entry.sy - 1) < 0.02 && Math.abs(turn - entry.turn) < 1)
            return;
        entry.actor.set_translation(x, y, 0);
        entry.actor.set_scale(sx, sy);
        entry.actor.rotation_angle_z = turn;
        entry.x = x;
        entry.y = y;
        entry.sx = sx;
        entry.sy = sy;
        entry.turn = turn;
    }
}
