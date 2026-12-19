// SPDX-License-Identifier: GPL-3.0-or-later
//
// The parts of the Aurora and Clock modules with no Shell in them.

import Gio from 'gi://Gio';

import {test, ok, equal, same, near} from './harness.js';

import {THEMES, THEME_SECONDS, themeColors, colorsAt, paletteAt, hexToRgb} from '../../extension/modules/aurora/palettes.js';
import {makeField, blobAt, blobsOn, TURN_SECONDS} from '../../extension/modules/aurora/field.js';
import {DECLARATIONS, CODE, UNIFORMS} from '../../extension/modules/aurora/shader.js';
import {
    timeText, faceFont, swing, driftPlan, faceAt, slideAt, colonOpacity, COLON_DIM, COLON_BRIGHT, MARGIN,
    hueOf, hsl, inks,
} from '../../extension/modules/clock/logic.js';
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

const still = (x, y) => ({wp: [{x, y, s: 1}, {x, y, s: 1}, {x, y, s: 1}], size: 100, dur: 60, phase: 0});

test('aurora: on a monitor, positions are in its pixels and the field turns', () => {
    const blob = still(10, 0);
    const canvas = {width: 1600, height: 900}; // 16:9: hundredths of the width, 16 px
    const [[x, y, r]] = blobsOn([blob], 0, canvas, {x: 0, y: 0});
    same([x, y, r], [800 + 10 * 16, 450, 50 * 16]);
    const [[x2]] = blobsOn([blob], 0, canvas, {x: 800, y: 0});
    equal(x2, 160, 'offset by the monitor\'s place in the canvas');
    const [[x3, y3]] = blobsOn([blob], TURN_SECONDS / 4, canvas, {x: 0, y: 0});
    near(x3, 800, 1e-9, 'a quarter turn');
    near(y3, 610, 1e-9);
});

test('aurora: the spread field matches milestone 3 on one monitor up to 16:9', () => {
    const field = makeField(mulberry32(3));
    // Milestone 3 sized everything in hundredths of the longer side.
    const before = (canvas, t) => {
        const unit = Math.max(canvas.width, canvas.height) / 100;
        return field.map(b => {
            const at = blobAt(b, t);
            const turn = (t / TURN_SECONDS) * Math.PI * 2;
            const x = at.x * Math.cos(turn) - at.y * Math.sin(turn);
            const y = at.x * Math.sin(turn) + at.y * Math.cos(turn);
            return [canvas.width / 2 + x * unit, canvas.height / 2 + y * unit, (b.size / 2) * at.s * unit];
        });
    };
    for (const canvas of [{width: 1920, height: 1080}, {width: 1080, height: 1920}, {width: 1280, height: 1024}]) {
        const now = blobsOn(field, 37, canvas, {x: 0, y: 0});
        before(canvas, 37).forEach((b, i) => b.forEach((v, k) => near(now[i][k], v, 1e-9,
            `${canvas.width}x${canvas.height} blob ${i}`)));
    }
});

test('aurora: across two monitors the blobs keep a monitor\'s size, spread out, and line up', () => {
    const blob = still(10, 5);
    const wide = {width: 3840, height: 1080};
    const [[x, y, r]] = blobsOn([blob], 0, wide, {x: 0, y: 0});
    const [[, y1, r1]] = blobsOn([blob], 0, {width: 1920, height: 1080}, {x: 0, y: 0});
    equal(r, r1, 'the same size as on one monitor');
    equal(y, y1, 'and the same height');
    near(x, 1920 + 10 * 38.4, 1e-9, 'side to side in hundredths of the width');
    const [[xRight, yRight]] = blobsOn([blob], 0, wide, {x: 1920, y: 0});
    near(xRight, x - 1920, 1e-9, 'the right monitor sees the same blob, shifted by its place');
    equal(yRight, y);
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
    const file = Gio.File.new_for_path('design/spanning.html');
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

test('clock: face size, from the monitor or the covered area', () => {
    equal(faceFont(1920, 1080), 281, '26 % of the height wins on 16:9');
    equal(faceFont(1080, 1920), 162, '15 % of the width wins on a portrait screen');
    equal(faceFont(3840, 1080), 281, 'two side by side: as on one');
});

const one = {x: 0, y: 0, width: 1920, height: 1080};
const centre = r => ({x: r.x + r.width / 2, y: r.y + r.height / 2});

test('clock: on one monitor the face starts in the middle and stays in range', () => {
    const plan = driftPlan(one, 800, 400, centre(one));
    near(plan.ax, (1920 * (1 - 2 * MARGIN) - 800) / 2, 1e-9);
    near(plan.ay, (1080 * (1 - 2 * MARGIN) - 400) / 2, 1e-9);
    equal(plan.px, 97, 'one 16:9 monitor: the prototype\'s period');
    same(faceAt(plan, 0), {x: 960 - 400, y: 540 - 200});
    for (let t = 0; t < 600; t += 0.37) {
        const at = faceAt(plan, t);
        ok(Number.isInteger(at.x) && Number.isInteger(at.y), `whole pixels at ${t}`);
        ok(at.x >= Math.floor(960 - plan.ax - 400) && at.x <= Math.ceil(960 + plan.ax - 400), `x in range at ${t}`);
        ok(at.y >= Math.floor(540 - plan.ay - 200) && at.y <= Math.ceil(540 + plan.ay - 200), `y in range at ${t}`);
    }
});

test('clock: across a wide area it keeps one monitor\'s speed and starts on the primary', () => {
    const area = {x: 0, y: 0, width: 3840, height: 1080};
    const right = {x: 1920, y: 0, width: 1920, height: 1080};
    const plan = driftPlan(area, 800, 400, centre(right));
    const ref = driftPlan(one, 800, 400, centre(one));
    ok(plan.px > 97, 'a longer period side to side');
    near(plan.ax / plan.px, ref.ax / ref.px, 1e-9, 'the same top speed');
    equal(plan.py, ref.py, 'up and down as before');
    same(faceAt(plan, 0), {x: 2880 - 400, y: 540 - 200}, 'centred on the primary monitor');
    ok(faceAt(plan, 5).x > faceAt(plan, 0).x, 'and moving on from there');
    // A start outside the range is brought in to its edge.
    const edge = driftPlan(area, 800, 400, {x: 99999, y: -99999});
    near(faceAt(edge, 0).x, Math.round(1920 + plan.ax - 400), 0.5);
    near(faceAt(edge, 0).y, Math.round(540 - plan.ay - 200), 0.5);
    near(swing(plan.tx, plan.px), (2880 - 1920 + plan.ax) / (2 * plan.ax), 1e-9);
});

test('clock: a digit slides in from below over 0.7 s; slower and without the slide when reduced', () => {
    const start = slideAt(0, 100, false);
    same(start, {done: false, inOpacity: 0, inY: 60, outOpacity: 255, outY: 0}, 'begins below');
    const mid = slideAt(350, 100, false);
    ok(mid.inOpacity > 200 && mid.inY < 10, 'ease-out: most of the way at half time');
    same(slideAt(700, 100, false), {done: true, inOpacity: 255, inY: 0, outOpacity: 0, outY: -60});
    for (let ms = 0; ms <= 700; ms += 7) {
        const s = slideAt(ms, 100, false);
        ok(Number.isInteger(s.inY) && Number.isInteger(s.outY), 'whole pixels');
    }
    const reduced = slideAt(700, 100, true);
    equal(reduced.done, false, 'twice as long');
    equal(reduced.inY, 0, 'no slide');
    equal(slideAt(1400, 100, true).done, true);
});

test('clock: the colon breathes between 35 % and 85 %, two seconds each way', () => {
    equal(colonOpacity(0), COLON_DIM);
    equal(colonOpacity(2), COLON_BRIGHT);
    equal(colonOpacity(4), COLON_DIM);
    for (let t = 0; t < 10; t += 0.13)
        ok(colonOpacity(t) >= COLON_DIM && colonOpacity(t) <= COLON_BRIGHT);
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
