// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Rain's drops on one monitor as a mesh: two triangles a drop, over its image in
// drops.png, placed as it hangs or runs. Plain JavaScript; water.js hands the numbers to
// Cogl. Drawing them this way instead of an actor a drop took the Rain from about 35 %
// to 23 % of a core on two 4K screens, and the owner couldn't tell the two apart side by
// side (spikes/drops, 2026-12-23).

import {SETTLE, SHAPES} from './drops.js';
import {SETTINGS} from './settings.js';

export const EDGE = 0.5;            // a drop's edge in its image, in half-images
export const DROP_COLUMNS = 3;      // drops.png: the drop images, three to a row
const DROP_ROWS = Math.ceil((SHAPES + 1) / DROP_COLUMNS);
const RUNNING = SHAPES;             // the running drop's image, after the clinging shapes
const LAND = 0.06;                  // seconds: a drop spreads on landing and pulls back
export const FLOATS = 4;            // a vertex: x and y in pixels, then u and v in drops.png
const VERTICES = 6;                 // a drop: two triangles

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** @returns {object} room for a monitor's drops, for writeDrops(): {data, vertices} */
export function makeMesh() {
    return {data: new Float32Array(FLOATS * VERTICES * 512), vertices: 0};
}

function put(f, o, x, y, u, v) {
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = u;
    f[o + 3] = v;
    return o + FLOATS;
}

/**
 * Writes the drops that show on one monitor into mesh.data, in the simulation's order,
 * and how many vertices that is into mesh.vertices. Each drop's square is turned about
 * its middle, then stretched along the screen's axes, as Clutter did a drop's actor
 * (clutter-actor.c, clutter_actor_real_apply_transform, 50.0 and 51.0).
 *
 * @param {object} mesh - from makeMesh(); its data grows when it needs to
 * @param {object} rain - from makeRain()
 * @param {object} view - the monitor, in pixels
 * @param {number} view.x - where it sits in the whole picture
 * @param {number} view.y - the same
 * @param {number} view.width - its size
 * @param {number} view.height - the same
 */
export function writeDrops(mesh, rain, {x: ox, y: oy, width, height}) {
    const {unit, sim} = rain;
    const room = sim.drops.length * FLOATS * VERTICES;
    if (mesh.data.length < room)
        mesh.data = new Float32Array(room * 2);
    const f = mesh.data, cw = 1 / DROP_COLUMNS, ch = 1 / DROP_ROWS;
    let o = 0;
    for (const d of sim.drops) {
        const spread = 1 + SETTINGS.spread * Math.exp(-d.age / LAND);
        const half = rain.radiusOf(d.m) * spread * unit / EDGE, long = rain.longOf(d.m);
        const x = d.x * unit - ox, y = d.y * unit - oy, reach = half * long * 1.6;
        if (x + reach <= 0 || x - reach >= width || y + reach <= 0 || y - reach >= height)
            continue;
        // Half its width and height, its turn and its image.
        let ax, ay, turn, image;
        if (d.running) {
            // Long when it's fast, round when it catches.
            const fast = 1 + 0.4 * rain.fastOf(d.vy);
            ax = half / Math.sqrt(fast);
            ay = half * fast * long;
            turn = 0;
            image = RUNNING;
        } else {
            // Heavy ones hang a little; a merge stretches one for a moment.
            const sag = (1 + 0.12 * clamp(d.m / SETTINGS.runMass, 0, 1)) * long;
            const squash = 1 + d.squash * Math.exp(-d.squashAge / SETTLE);
            ax = half * d.stretch * squash;
            ay = half / d.stretch * sag / Math.sqrt(squash);
            turn = d.turn;
            image = d.shape;
        }
        // Corner (i, j), each -1 or 1, goes to (x + ax (i c - j s), y + ay (i s + j c)).
        const c = Math.cos(turn), s = Math.sin(turn);
        const topLeftX = x + ax * (s - c), topLeftY = y - ay * (s + c);
        const topRightX = x + ax * (c + s), topRightY = y + ay * (s - c);
        const bottomRightX = x + ax * (c - s), bottomRightY = y + ay * (s + c);
        const bottomLeftX = x - ax * (c + s), bottomLeftY = y + ay * (c - s);
        const u0 = image % DROP_COLUMNS * cw, v0 = Math.floor(image / DROP_COLUMNS) * ch;
        const u1 = u0 + cw, v1 = v0 + ch;
        o = put(f, o, topLeftX, topLeftY, u0, v0);
        o = put(f, o, topRightX, topRightY, u1, v0);
        o = put(f, o, bottomRightX, bottomRightY, u1, v1);
        o = put(f, o, topLeftX, topLeftY, u0, v0);
        o = put(f, o, bottomRightX, bottomRightY, u1, v1);
        o = put(f, o, bottomLeftX, bottomLeftY, u0, v1);
    }
    mesh.vertices = o / FLOATS;
}
