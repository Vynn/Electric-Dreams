// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: writes the rain spike's drop shapes as PNG images, for St to show as each
// drop actor's background image. Run with plain gjs (not inside Shell):
//   gjs -m spikes/rain/make-shapes.js <folder>
// install.sh and run.sh run it. Writes drop-0.png to drop-7.png (irregular clinging
// drops) and drop-8.png (a running drop), 128 pixels square, white, the alpha being the
// water's depth: a dome from DEPTH at the drop's edge to 1 in its middle, with a short
// skirt outside the edge that lets close drops reach for each other. And sheet.png, every
// trail piece and spot in blue, 8 to a row, for drawing them all as one actor: 32 upright
// trail pieces (8 ratios of top width to bottom width, each with its ends soft or hard),
// then 64 spots (each clinging shape, already turned 8 ways). The same shapes, in the same
// order, as makeAtlas() in design/rain.html, with a fixed seed and the owner's trail
// softness and taper.

import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';

const CELL = 128;
const SHAPES = 8;
const DEPTH = 0.42;   // ED_DEPTH in the shader
const EDGE = 0.5;     // a clinging drop's edge, in half-cells
const TAPERS = 8;     // trail pieces: ratios of top width to bottom width
const TRAIL_SOFT = 0.75;    // "Edge softness" and "Older end, as wide as": the owner's
const TRAIL_TAPER = 0.3;    // third tuning, 2026-12-21
const TURNS = 8;      // the turns each spot comes in

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rng(a) {
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function smin(a, b, k) {
    const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
    return b + (a - b) * h - k * h * (1 - h);
}

// Lobes as circles (x, y, r) in half-cells, y down, for shape i.
function lobesOf(i, rand) {
    if (i === SHAPES)   // running: a round head low down, a short tail above
        return [{x: 0, y: 0.12, r: EDGE * 0.95}, {x: 0, y: -0.14, r: EDGE * 0.6}, {x: 0, y: -0.36, r: EDGE * 0.3}];
    const lobes = [{x: (rand() - 0.5) * 0.06, y: (rand() - 0.5) * 0.06, r: EDGE * (0.82 + rand() * 0.12)}];
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
        // Within the cell: offset, radius and the skirt (0.3) stay under 1.
        const a = rand() * Math.PI * 2, r = EDGE * (0.35 + rand() * 0.35);
        const off = EDGE * (0.3 + rand() * 0.35);
        lobes.push({x: Math.cos(a) * off, y: Math.sin(a) * off, r});
    }
    return lobes;
}

const folder = ARGV[0];
if (!folder) {
    printerr('usage: gjs -m make-shapes.js <folder>');
    imports.system.exit(1);
}
GLib.mkdir_with_parents(folder, 0o755);

const smooth = u => u * u * (3 - 2 * u);
const rand = rng(20261220);
const shapes = Array.from({length: SHAPES + 1}, (_, i) => lobesOf(i, rand));

// How far (x, y) is outside a shape made of lobes; negative inside.
function outside(lobes, x, y) {
    let sd = 9;
    for (const l of lobes)
        sd = smin(sd, Math.hypot(x - l.x, y - l.y) - l.r, 0.12);
    return sd;
}

// The water's depth at (x, y) in a drop.
function drop(lobes, x, y) {
    const sd = outside(lobes, x, y);
    if (sd >= 0)
        return DEPTH * (1 - clamp(sd / 0.3, 0, 1)) ** 2.2;
    const u = clamp(-sd / (EDGE * 0.85), 0, 1);
    return DEPTH + (1 - DEPTH) * (1 - (1 - u) ** 2);
}

// Trail piece t: clear through its middle, soft at its sides; its ends are soft at a
// trail's top and bottom, hard where it joins the next piece.
function trail(t, x, y) {
    const ends = Math.floor(t / TAPERS), softTop = !(ends & 1), softBottom = !(ends & 2);
    const ratio = TRAIL_TAPER + (1 - TRAIL_TAPER) * (t % TAPERS) / (TAPERS - 1);
    const hw = ratio + (1 - ratio) * (y + 1) / 2;
    const across = 1 - clamp((Math.abs(x) / hw - (1 - TRAIL_SOFT)) / TRAIL_SOFT, 0, 1);
    const along = (softTop ? clamp((y + 1) / 0.3, 0, 1) : 1) * (softBottom ? clamp((1 - y) / 0.08, 0, 1) : 1);
    return smooth(across) * smooth(along);
}

// Spot n: a clinging shape, clear inside and soft at its edge, turned.
function spot(n, x, y) {
    const a = n % TURNS / TURNS * Math.PI * 2, c = Math.cos(a), k = Math.sin(a);
    const sd = outside(shapes[Math.floor(n / TURNS)], c * x + k * y, c * y - k * x);
    return smooth(clamp((0.04 - sd) / (0.04 + 0.4 * EDGE * TRAIL_SOFT), 0, 1));
}

// Writes cells, `columns` to a row, in one colour, their alpha from alphaOf(cell, x, y),
// x and y from -1 to 1 across the cell.
function write(name, cells, columns, [r, g, b], alphaOf) {
    const w = columns * CELL, h = Math.ceil(cells / columns) * CELL;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < cells; i++) {
        const cx = i % columns * CELL, cy = Math.floor(i / columns) * CELL;
        for (let py = 0; py < CELL; py++) {
            for (let px = 0; px < CELL; px++) {
                const a = alphaOf(i, (px + 0.5) / CELL * 2 - 1, (py + 0.5) / CELL * 2 - 1);
                data.set([r, g, b, Math.round(clamp(a, 0, 1) * 255)], ((cy + py) * w + cx + px) * 4);
            }
        }
    }
    const pixbuf = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(data), GdkPixbuf.Colorspace.RGB, true, 8, w, h, w * 4);
    pixbuf.savev(GLib.build_filenamev([folder, name]), 'png', [], []);
}
shapes.forEach((lobes, i) => write(`drop-${i}.png`, 1, 1, [255, 255, 255], (_, x, y) => drop(lobes, x, y)));
write('sheet.png', 4 * TAPERS + SHAPES * TURNS, 8, [0, 0, 255],
    (i, x, y) => i < 4 * TAPERS ? trail(i, x, y) : spot(i - 4 * TAPERS, x, y));
print(`Drop shapes written to ${folder}`);
