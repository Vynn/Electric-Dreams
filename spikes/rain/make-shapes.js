// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: writes the rain spike's drop shapes as PNG images, for St to show as each
// drop actor's background image. Run with plain gjs (not inside Shell):
//   gjs -m spikes/rain/make-shapes.js <folder>
// install.sh and run.sh run it. Writes drop-0.png to drop-7.png (irregular clinging
// drops) and drop-8.png (a running drop), 128 pixels square, white, the alpha being the
// water's depth: a dome from DEPTH at the drop's edge to 1 in its middle, with a short
// skirt outside the edge that lets close drops reach for each other. And drop-9.png, an
// upright trail piece: blue, clear all through its middle, soft at its sides and ends. The same
// shapes as makeAtlas() in design/rain.html, with a fixed seed.

import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';

const CELL = 128;
const SHAPES = 8;
const DEPTH = 0.42;   // ED_DEPTH in the shader
const EDGE = 0.5;     // a clinging drop's edge, in half-cells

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

const smooth = t => t * t * (3 - 2 * t);
const rand = rng(20261220);
for (let i = 0; i <= SHAPES + 1; i++) {
    const trail = i === SHAPES + 1;
    const lobes = trail ? [] : lobesOf(i, rand);
    const data = new Uint8Array(CELL * CELL * 4);
    for (let py = 0; py < CELL; py++) {
        for (let px = 0; px < CELL; px++) {
            const x = (px + 0.5) / CELL * 2 - 1, y = (py + 0.5) / CELL * 2 - 1;
            let a;
            if (trail) {
                // Its soft ends lie under the next piece's clear middle, so pieces join
                // without a seam and overlaps never show.
                a = smooth(1 - clamp((Math.abs(x) - 0.2) / 0.8, 0, 1)) *
                    smooth(1 - clamp((Math.abs(y) - 0.75) / 0.25, 0, 1));
            } else {
                let sd = 9;
                for (const l of lobes)
                    sd = smin(sd, Math.hypot(x - l.x, y - l.y) - l.r, 0.12);
                if (sd < 0) {
                    const u = clamp(-sd / (EDGE * 0.85), 0, 1);
                    a = DEPTH + (1 - DEPTH) * (1 - (1 - u) ** 2);
                } else {
                    a = DEPTH * (1 - clamp(sd / 0.3, 0, 1)) ** 2.2;
                }
            }
            const o = (py * CELL + px) * 4;
            data[o] = data[o + 1] = trail ? 0 : 255;
            data[o + 2] = 255;
            data[o + 3] = Math.round(clamp(a, 0, 1) * 255);
        }
    }
    const pixbuf = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(data), GdkPixbuf.Colorspace.RGB,
        true, 8, CELL, CELL, CELL * 4);
    pixbuf.savev(GLib.build_filenamev([folder, `drop-${i}.png`]), 'png', [], []);
}
print(`Drop shapes written to ${folder}`);
