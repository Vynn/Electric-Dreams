// SPDX-License-Identifier: GPL-3.0-or-later
//
// The parts of the Aurora and Clock modules with no Shell in them.

import Gio from 'gi://Gio';

import {test, ok, equal, same, near} from './harness.js';

import {THEMES, THEME_SECONDS, themeColors, colorsAt, paletteAt, hexToRgb} from '../../extension/modules/aurora/palettes.js';
import {makeField, blobAt, blobsOn, TURN_SECONDS} from '../../extension/modules/aurora/field.js';
import {DECLARATIONS, CODE, UNIFORMS} from '../../extension/modules/aurora/shader.js';
import {timeText, faceFont, driftRange, drift, hueOf, hsl, inks} from '../../extension/modules/clock/logic.js';
import {mulberry32} from '../../extension/lib/timebase.js';

/* ---------- Aurora: palettes ---------- */

test('aurora: themes blend at a constant pace, never holding', () => {
    same(colorsAt(0), themeColors(0));
    same(colorsAt(THEMES.length), themeColors(0), 'the loop wraps');
    const quarter = colorsAt(1.25);
    const a = themeColors(1).c[0];
    const b = themeColors(2).c[0];
    near(quarter.c[0][0], a[0] + (b[0] - a[0]) * 0.25, 1e-12);
    // Equal steps in time move equal distances between two themes.
    const step = THEME_SECONDS / 10;
    const at = t => paletteAt({t, start: 0, fixed: null, reduced: false}).c[1][2];
    near(at(step * 2) - at(step), at(step * 3) - at(step * 2), 1e-12);
    same(paletteAt({t: THEME_SECONDS, start: 0, fixed: null, reduced: false}), themeColors(1));
});

test('aurora: reduced motion halves the pace; a fixed theme holds', () => {
    same(paletteAt({t: THEME_SECONDS * 2, start: 1, fixed: null, reduced: true}), themeColors(2));
    same(paletteAt({t: 999, start: 0, fixed: 3, reduced: false}), themeColors(3));
    same(hexToRgb('#ff8000'), [1, 128 / 255, 0]);
});

/* ---------- Aurora: field ---------- */

test('aurora: the same random sequence makes the same field', () => {
    const a = makeField(mulberry32(5));
    const b = makeField(mulberry32(5));
    same(a, b);
    equal(a.length, 5);
    for (const blob of a) {
        ok(blob.dur >= 40 && blob.dur <= 90, 'loop of 40 to 90 s');
        ok(blob.wp.every(w => Math.abs(w.x) <= 38 && Math.abs(w.y) <= 28), 'waypoints in range');
    }
});

test('aurora: blobs pass through their waypoints and loop', () => {
    const blob = {wp: [{x: 0, y: 0, s: 1}, {x: 30, y: 10, s: 1.2}, {x: -20, y: -5, s: 0.8}], size: 80, dur: 60, phase: 0};
    same(blobAt(blob, 0), {x: 0, y: 0, s: 1});
    same(blobAt(blob, 20), {x: 30, y: 10, s: 1.2});
    near(blobAt(blob, 40).x, -20, 1e-9);
    same(blobAt(blob, 60), blobAt(blob, 0));
});

test('aurora: on a monitor, positions are in its pixels and the field turns', () => {
    const blob = {wp: [{x: 10, y: 0, s: 1}, {x: 10, y: 0, s: 1}, {x: 10, y: 0, s: 1}], size: 100, dur: 60, phase: 0};
    const canvas = {width: 2000, height: 1000};
    const [[x, y, r]] = blobsOn([blob], 0, canvas, {x: 0, y: 0});
    same([x, y, r], [1000 + 10 * 20, 500, 50 * 20]);
    const [[x2]] = blobsOn([blob], 0, canvas, {x: 1000, y: 0});
    equal(x2, 200, 'offset by the monitor\'s place in the canvas');
    const [[x3, y3]] = blobsOn([blob], TURN_SECONDS / 4, canvas, {x: 0, y: 0});
    near(x3, 1000, 1e-9, 'a quarter turn');
    near(y3, 700, 1e-9);
});

/* ---------- Aurora: shader ---------- */

test('aurora: the shader declares every uniform module.js sets', () => {
    for (const [name, size] of Object.entries(UNIFORMS)) {
        const type = size === 1 ? 'float' : `vec${size}`;
        ok(DECLARATIONS.includes(`uniform ${type} ${name};`), `uniform ${type} ${name}`);
    }
    ok(CODE.includes('cogl_color_out'), 'writes the fragment colour');
});

test('aurora: the design study runs the same shader', () => {
    const file = Gio.File.new_for_path('design/clock-over-aurora.html');
    const [, bytes] = file.load_contents(null);
    const study = new TextDecoder().decode(bytes);
    ok(study.includes(`const AURORA_DECLARATIONS = \`${DECLARATIONS}\`;`), 'declarations match');
    ok(study.includes(`const AURORA_CODE = \`${CODE}\`;`), 'code matches');
});

/* ---------- Clock ---------- */

test('clock: digits on 24- and 12-hour clocks', () => {
    same(timeText(9, 5, false), {hours: '09', minutes: '05', pm: false});
    same(timeText(0, 0, true), {hours: '12', minutes: '00', pm: false});
    same(timeText(12, 30, true), {hours: '12', minutes: '30', pm: true});
    same(timeText(21, 7, true), {hours: '9', minutes: '07', pm: true});
});

test('clock: face size and drift range', () => {
    equal(faceFont(1920, 1080), 281, '26 % of the height wins on 16:9');
    equal(faceFont(1080, 1920), 162, '15 % of the width wins on a portrait screen');
    same(driftRange(1000, 500, 400, 200), {ax: 240, ay: 120});
    same(driftRange(1000, 500, 2000, 900), {ax: 0, ay: 0}, 'never negative');
});

test('clock: the drift stays in range and swings back', () => {
    for (let t = 0; t < 400; t += 0.7) {
        const p = drift(t, 300, 100);
        ok(Math.abs(p.x) <= 300 + 1e-9 && Math.abs(p.y) <= 100 + 1e-9, `in range at ${t}`);
    }
    same(drift(0, 300, 100), {x: -300, y: -100});
    near(drift(97, 300, 100).x, 300, 1e-9);
    near(drift(194, 300, 100).x, -300, 1e-9);
});

test('clock: colours from the background\'s hue', () => {
    equal(hueOf([1, 0, 0]), 0);
    near(hueOf([0, 0.88, 0.64]), 163.6, 0.1);
    equal(hueOf([0.5, 0.5, 0.5]), 0);
    const [r, g, b] = hsl(120, 100, 50);
    near(r, 0, 1e-9);
    near(g, 1, 1e-9);
    near(b, 0, 1e-9);
    // hsl(0 35% 90%) = 0.935, 0.865, 0.865; hsl(0 30% 90%) = 0.93, 0.87, 0.87.
    same(inks(0), {ink: 'rgb(238, 221, 221)', track: 'rgba(237, 222, 222, 0.12)'});
});
