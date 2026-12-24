// SPDX-License-Identifier: GPL-3.0-or-later
//
// One monitor's part of the Rain: the water layer, and the glass shader over it. The
// layer is never seen itself: the shader (shader.js) reads it and draws the garden, the
// fog and the drops from it. Its red is the water's depth, and blue over red is where the
// fog is cleared.
//
// How it's drawn was measured on two 4K screens (docs/research, "Trails and smudges as
// one actor", 2026-12-21, and "Drops as one mesh", 2026-12-23):
// - One actor (Strokes) draws all the trail pieces and smudges. An actor each ran out of
//   time at 400 on each screen; this keeps 30 frames a second at 800.
// - One actor (Drops) draws every drop over them, as one mesh (mesh.js). With an actor a
//   drop, Shell took about 35 % of a core; with the mesh, 23 %. Most of the difference
//   was painting.
// The images are made by tools/make-rain-images.js.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {createShaderEffect} from '../../lib/compat.js';
import {TAPERS, TURNS} from './drops.js';
import {EDGE, FLOATS, makeMesh, writeDrops} from './mesh.js';
import {SETTINGS, SHADER_SETTINGS} from './settings.js';
import {DECLARATIONS, CODE} from './shader.js';

const IMAGES = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('images');
const CELL = 128;                // the sheet's cells, in its own pixels
const SPOTS = 4 * TAPERS;        // the sheet's first spot, after the trail pieces

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The Cogl context as Shell's own js/ui/screenshot.js gets it (50.0 and 51.0).
const coglContext = () => global.stage.context.get_backend().get_cogl_context();

// One of the images as a texture; Cogl multiplies its colours by their alpha.
function loadImage(name) {
    const image = GdkPixbuf.Pixbuf.new_from_file(IMAGES.get_child(name).get_path());
    return Cogl.Texture2D.new_from_data(coglContext(), image.get_width(), image.get_height(),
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
        this._sheet = loadImage('sheet.png');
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

// Every drop on the monitor, as one mesh: two triangles a drop over its image in
// drops.png, from mesh.js. A paint node can't take a mesh from JavaScript:
// clutter_paint_node_add_primitive() is left out of introspection (clutter-paint-node.c,
// 50.0 and 51.0). So this draws in paint(), which Clutter calls for every actor after
// paint_node() (clutter-actor.c, clutter_actor_continue_paint), straight into the
// paint context's framebuffer.
//
// The mesh goes into one buffer, made once and filled again every step; it's only made
// anew when the mesh needs more room. A new buffer every step kept about 80 MB more of
// Shell's memory, headless on two 4K screens (docs/research, "The drops as one mesh").
const STRIDE = FLOATS * 4; // bytes a vertex

const Drops = GObject.registerClass(
class ElectricDreamsRainDrops extends Clutter.Actor {
    _init(params) {
        super._init(params);
        this._pipeline = Cogl.Pipeline.new(coglContext());
        this._pipeline.set_layer_texture(0, loadImage('drops.png'));
        this._mesh = makeMesh();
        this._clearBuffer();
    }

    /**
     * The drops that show on this monitor, as they are now.
     *
     * @param {object} rain - from makeRain()
     * @param {object} view - {x, y, width, height}: the monitor, in the whole picture
     */
    update(rain, view) {
        writeDrops(this._mesh, rain, view);
        const {data, vertices} = this._mesh;
        if (this._room !== data.byteLength)
            this._makeBuffer(data.byteLength);
        if (vertices) {
            const bytes = vertices * STRIDE;
            this._buffer.set_data(0, new Uint8Array(data.buffer, 0, bytes), bytes);
        }
        this._primitive.set_n_vertices(vertices);
        this._vertices = vertices;
        this.queue_redraw();
    }

    // A buffer of `bytes`, marked as one that changes often, and the primitive that reads
    // it: a position and an image coordinate a vertex, as mesh.js writes them.
    _makeBuffer(bytes) {
        this._buffer = Cogl.AttributeBuffer.new_with_size(coglContext(), bytes);
        this._buffer.set_update_hint(Cogl.BufferUpdateHint.DYNAMIC);
        this._primitive = Cogl.Primitive.new_with_attributes(Cogl.VerticesMode.TRIANGLES, 0, [
            Cogl.Attribute.new(this._buffer, 'cogl_position_in', STRIDE, 0, 2, Cogl.AttributeType.FLOAT),
            Cogl.Attribute.new(this._buffer, 'cogl_tex_coord0_in', STRIDE, 8, 2, Cogl.AttributeType.FLOAT),
        ]);
        this._room = bytes;
    }

    _clearBuffer() {
        this._buffer = this._primitive = null;
        this._room = this._vertices = 0;
    }

    // Lets go of the mesh.
    clear() {
        this._clearBuffer();
    }

    vfunc_paint(paintContext) {
        if (this._vertices)
            this._primitive.draw(paintContext.get_framebuffer(), this._pipeline);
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
        this._view = {x: place.x, y: place.y, width, height};
        this._rain = rain;

        // The shader replaces what this draws; it needs to draw something. Clipped, so
        // drops over the edge don't make the shader's picture wider than the monitor.
        this._layer = new St.Widget({
            width, height, clip_to_allocation: true,
            style: 'background-color: rgba(0, 0, 0, 0.004);',
        });
        this._strokes = new Strokes(SETTINGS.smudge, {width, height});
        this._drops = new Drops({width, height});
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
    }

    // Lets go of the mesh; the actors are destroyed with the one they were added to.
    destroy() {
        this._drops.clear();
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
        this._drops.update(this._rain, this._view);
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
}
