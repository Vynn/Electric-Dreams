// SPDX-License-Identifier: GPL-3.0-or-later
//
// The parts of the Rain module with no Shell in them, and that the design study
// (design/rain.html) still has the same shader, settings, light and drops: parts of the
// page are run here beside the module's.

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';

import {test, ok, equal, same, near} from './harness.js';

import {GARDEN, GLASS, CODE, DECLARATIONS, UNIFORMS} from '../../extension/modules/rain/shader.js';
import {SETTINGS, SHADER_SETTINGS} from '../../extension/modules/rain/settings.js';
import {LIGHTS, lightAt} from '../../extension/modules/rain/light.js';
import {makeRain, SETTLE, SHAPES, TURNS} from '../../extension/modules/rain/drops.js';
import {DROP_COLUMNS, EDGE, FLOATS, writeDrops} from '../../extension/modules/rain/mesh.js';
import {USUAL_SUN} from '../../extension/lib/context/sun.js';
import {mulberry32} from '../../extension/lib/timebase.js';
import {rainImages} from '../../tools/rain-images.js';

function read(path) {
    const [, bytes] = Gio.File.new_for_path(path).load_contents(null);
    return new TextDecoder().decode(bytes);
}
const study = read('design/rain.html');

// The study's code from `from` up to `to`.
function part(from, to) {
    const a = study.indexOf(from), b = study.indexOf(to, a);
    ok(a >= 0 && b > a, `the study has "${a < 0 ? from : to}"`);
    return study.slice(a, b);
}

/* ---------- settings, shader, light: as in the study ---------- */

const studySettings = () => {
    const groups = new Function(`${part('const TUNING = [', '// The shader\'s tuning')}\nreturn TUNING;`)();
    return Object.fromEntries(groups.flatMap(([, rows]) => rows.map(row => [row[0], row[5]])));
};

test('rain: the settings are the study\'s defaults', () => {
    same(Object.fromEntries(Object.entries(SETTINGS).sort()), Object.fromEntries(Object.entries(studySettings()).sort()));
});

test('rain: the design study runs the same shader', () => {
    ok(study.includes(`const GARDEN_DECLARATIONS = \`${GARDEN}\`;`), 'the garden matches');
    ok(study.includes(`const GLASS_DECLARATIONS = GARDEN_DECLARATIONS + \`${GLASS}\`;`), 'the glass matches');
    ok(study.includes(`const GLASS_CODE = \`${CODE}\`;`), 'the code matches');
});

test('rain: every uniform is declared, listed and set', () => {
    const declared = [...DECLARATIONS.matchAll(/^uniform (float|vec([234])) (\w+);/gm)].map(m => [m[3], Number(m[2] ?? 1)]);
    same(Object.fromEntries(declared), UNIFORMS);
    const water = read('extension/modules/rain/water.js');
    for (const name of Object.keys(UNIFORMS))
        ok(name in SHADER_SETTINGS || water.includes(`${name}: `), `${name} is set`);
    for (const [name, key] of Object.entries(SHADER_SETTINGS))
        ok(name in UNIFORMS && key in SETTINGS, `${name} from ${key}`);
});

test('rain: at the usual times the light is the study\'s, all day', () => {
    const studyLight = new Function(`
        const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
        ${part('const LIGHTS = {', '/* ---------- as decided before')}
        ${part('const ease = ', 'const easeOutQuart')}
        ${part('const hex = ', 'const seed = ')}
        ${part('function lightAt(hours) {', 'function hueOf(')}
        return lightAt;`)();
    for (let h = 0; h < 24; h += 0.25) {
        const theirs = studyLight(h), ours = lightAt(h, USUAL_SUN);
        near(ours.moon, theirs.moon, 1e-9, `the moon at ${h}`);
        for (const key of ['sky', 'skyHi', 'leaf', 'leafHi', 'lawn', 'glint', 'fog'])
            ours[key].forEach((v, i) => near(v, theirs[key][i], 1e-9, `${key} at ${h}`));
    }
});

test('rain: the light follows the sun: dawn at sunrise, dusk at sunset, no jumps', () => {
    const days = [[6.75, 18.75], [8.9, 15.8], [3.1, 22.9], [10.4, 13.4], [1.5, 22.5]];
    for (const [sunrise, sunset] of days) {
        const at = h => lightAt(h, {sunrise, sunset});
        const name = `${sunrise} to ${sunset}`;
        near(at(sunrise).sky[0], LIGHTS.dawn.sky[0], 1e-9, `dawn, ${name}`);
        near(at(sunset).sky[0], LIGHTS.dusk.sky[0], 1e-9, `dusk, ${name}`);
        same(at((sunrise + sunset) / 2), LIGHTS.day, `midday, ${name}`);
        const night = (((sunrise + sunset + 24) / 2 + 0.125) % 24 + 24) % 24; // the middle of the dark
        near(at(night).moon, 1, 1e-9, `moonlit, ${name}`);
        let before = at(24 - 1 / 60);
        for (let m = 0; m < 24 * 60; m++) {
            const now = at(m / 60);
            ok(Math.abs(now.sky[0] - before.sky[0]) < 0.02, `no jump at ${m / 60}, ${name}`);
            before = now;
        }
    }
});

/* ---------- drops ---------- */

const one = [{x: 0, y: 0, width: 1920, height: 1080}];
const two = [...one, {x: 1920, y: 0, width: 1920, height: 1080}];

function rainOn(monitors, {seed = 1, settings} = {}) {
    const rain = makeRain({random: mulberry32(seed), primaryHeight: 1080, settings: {...SETTINGS, ...settings}});
    monitors.forEach(m => rain.addMonitor(m));
    return rain;
}

// Runs the rain for some seconds at 30 steps a second, calling check after each.
function run(rain, seconds, check = () => {}) {
    for (let i = 0; i < seconds * 30; i++) {
        rain.step(1 / 30);
        check(rain.sim);
    }
}

test('rain: the design study simulates the same drops', () => {
    const random = mulberry32(7);
    const theirs = new Function('tune', 'performance', 'Math', `
        const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
        const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
        const spotCell = (shape, turn) => shape * ${TURNS} + turn;
        ${part('const UNIT_H = 800;', '/* =====================================================================================\n * The drop shapes')}
        return {sim, simLayout, simStep};`)(SETTINGS, {now: () => 0},
        Object.create(Math, {
            random: {value: random},
            ...Object.fromEntries(Object.getOwnPropertyNames(Math).filter(k => k !== 'random').map(k => [k, {value: Math[k]}])),
        }));
    theirs.simLayout(two.map(m => ({x: m.x, y: m.y, w: m.width, h: m.height})), {x: 0, y: 0, w: 3840, h: 1080}, {h: 1080});
    const ours = rainOn(two, {seed: 7});
    for (let i = 0; i < 45 * 30; i++)
        theirs.simStep(1 / 30);
    run(ours, 45);
    const drop = d => [d.x, d.y, d.m, d.running, d.vy, d.shape, d.turn];
    ok(ours.sim.drops.length > 300 && ours.sim.trails.length > 3 && ours.sim.spots.length > 20, 'enough to compare');
    same(ours.sim.drops.map(drop), theirs.sim.drops.map(drop), 'drops');
    for (const kind of ['trails', 'slides'])
        same(ours.sim[kind].map(t => [t.w, t.pieces]), theirs.sim[kind].map(t => [t.w, t.pieces]), kind);
    same(ours.sim.spots.map(s => [s.x, s.y, s.shape * TURNS + s.turn]), theirs.sim.spots.map(s => [s.x, s.y, s.cell]), 'spots');
});

test('rain: starts on dry glass and fills it', () => {
    const rain = rainOn(one);
    equal(rain.sim.drops.length, 0);
    rain.advance(5);
    equal(rain.sim.drops.length, 0, 'the first time only sets the clock');
    run(rain, 60);
    ok(rain.sim.drops.length > 300, `${rain.sim.drops.length} drops after a minute`);
});

test('rain: every monitor\'s copy can ask for a time; it passes once', () => {
    const rain = rainOn(two);
    for (const t of [10, 10, 10.033, 10.033, 10.066])
        rain.advance(t);
    near(rain.sim.time, 0.066, 1e-9);
    rain.advance(10);
    near(rain.sim.time, 0.066, 1e-9, 'never backwards');
    rain.advance(70);
    near(rain.sim.time, 0.166, 1e-9, 'a stalled frame skips ahead, not a minute of steps');
});

test('rain: within its budgets in the hardest rain the settings allow', () => {
    const rain = rainOn(two, {settings: {rain: 30, gusts: 0, runners: 20, fogReturn: 60}});
    const within = (m, x) => x * rain.unit >= m.x && x * rain.unit < m.x + m.width;
    let most = 0;
    run(rain, 60, sim => {
        for (const mon of sim.monitors) {
            ok(mon.here.length + mon.running <= SETTINGS.drops, 'drops a monitor');
            most = Math.max(most, mon.running);
        }
        ok(sim.trails.concat(sim.slides, sim.spots).every(t => t.fading === null || sim.time - t.fading < 2), 'faded ones go');
    });
    ok(most > 10, 'many run at once');
    for (const m of two) {
        const {trails, slides, spots} = rain.sim;
        const pieces = trails.filter(t => within(m, t.pieces[0].x)).reduce((n, t) => n + t.pieces.length, 0) +
            slides.filter(t => within(m, t.pieces[0].x)).length + spots.filter(s => within(m, s.x)).length;
        ok(pieces > 400 && pieces <= 900, `${pieces} trail pieces and smudges`);
    }
});

// Splashes land past the edges, and drops slip or stop below the bottom (also below a
// shorter monitor beside a taller one). Off every monitor, nothing counted them, so they
// stayed for good: about 2 a minute, and after 3 hours the step took twice as long.
test('rain: a clinging drop off every monitor dries up', () => {
    const uneven = [one[0], {x: 1920, y: 0, width: 1280, height: 720}];
    for (const monitors of [two, uneven]) {
        const rain = rainOn(monitors, {seed: 11});
        const on = d => rain.sim.monitors.some(m => d.x >= m.x && d.x < m.x + m.w && d.y >= m.y && d.y < m.y + m.h);
        const off = new Set();
        run(rain, 60, sim => {
            for (const d of sim.drops) {
                if (on(d))
                    continue;
                ok(d.running || d.dry, `clinging off the glass, at ${d.x}, ${d.y}`);
                off.add(d);
            }
        });
        ok(off.size > 20, `${off.size} drops off the glass, ${monitors[1].width} wide beside`);
    }
});

test('rain: a drop at critical size only speeds up, and sweeps its path clear', () => {
    const rain = rainOn(one, {seed: 3, settings: {runners: 12, gusts: 0}});
    const critical = SETTINGS.crit * SETTINGS.runMass;
    const speeds = new Map();
    let seen = 0;
    run(rain, 60, sim => {
        for (const d of sim.drops) {
            if (!d.running || d.m < critical)
                continue;
            const before = speeds.get(d);
            if (before !== undefined) {
                seen++;
                ok(d.vy >= before - 1e-9, `slowed from ${before} to ${d.vy}`);
            }
            speeds.set(d, d.vy);
        }
    });
    ok(seen > 100, `${seen} steps at critical size`);
});

test('rain: drops cross from one monitor to the next; the units follow the primary', () => {
    const rain = makeRain({random: mulberry32(1), primaryHeight: 2160});
    equal(rain.unit, 2.7, '4K: 2.7 pixels a unit');
    const side = rainOn(two, {settings: {gusts: 0}});
    run(side, 5);
    const [left, right] = side.sim.monitors;
    ok(left.here.length > 50 && right.here.length > 50, 'it rains on both');
    equal(right.x, left.w, 'side by side in units too');
});

/* ---------- the drops' mesh ---------- */

// Where Clutter put a drop's actor before the mesh (water.js until 2026-12-23): a 64-pixel
// square at (-32, -32), its pivot in the middle, moved to the drop, scaled and turned.
// Clutter's matrix for it, applied to points as rows: the pivot to the origin, turn,
// scale, then to the drop (clutter-actor.c, clutter_actor_real_apply_transform, 50.0 and
// 51.0). The order was checked against Clutter's own get_abs_allocation_vertices() on
// 50.1, headless: the same to 0.003 pixels.
function actorCorners(rain, d, view) {
    const BASE = 64, LAND = 0.06, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const spread = 1 + SETTINGS.spread * Math.exp(-d.age / LAND);
    const half = rain.radiusOf(d.m) * spread * rain.unit / EDGE, long = rain.longOf(d.m);
    const x = d.x * rain.unit - view.x, y = d.y * rain.unit - view.y, s = 2 * half / BASE;
    let sx, sy, degrees;
    if (d.running) {
        const fast = 1 + 0.4 * rain.fastOf(d.vy);
        [sx, sy, degrees] = [s / Math.sqrt(fast), s * fast * long, 0];
    } else {
        const sag = (1 + 0.12 * clamp(d.m / SETTINGS.runMass, 0, 1)) * long;
        const squash = 1 + d.squash * Math.exp(-d.squashAge / SETTLE);
        [sx, sy, degrees] = [s * d.stretch * squash, s / d.stretch * sag / Math.sqrt(squash), d.turn * 180 / Math.PI];
    }
    const a = degrees * Math.PI / 180;
    const turn = [[Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)]];   // a row times this
    const inside = x + half * long * 1.6 > 0 && x - half * long * 1.6 < view.width &&
        y + half * long * 1.6 > 0 && y - half * long * 1.6 < view.height;
    const corners = [[0, 0], [BASE, 0], [BASE, BASE], [0, BASE]].map(([u, v]) => {
        const p = [u - BASE / 2, v - BASE / 2];
        const r = [p[0] * turn[0][0] + p[1] * turn[1][0], p[0] * turn[0][1] + p[1] * turn[1][1]];
        // The allocation's origin, the pivot and the translation: -32 + 32 + x.
        return [r[0] * sx + x, r[1] * sy + y];
    });
    return {inside, corners, image: d.running ? SHAPES : d.shape};
}

test('rain: the mesh puts each drop where its actor was, and only those that show', () => {
    const rain = rainOn(two, {seed: 5, settings: {runners: 12}});
    run(rain, 30);
    const kinds = {running: 0, turned: 0};
    for (const view of two) {
        const mesh = {data: new Float32Array(FLOATS), vertices: 0}; // too small: it grows
        writeDrops(mesh, rain, view);
        let v = 0;
        for (const d of rain.sim.drops) {
            const {inside, corners, image} = actorCorners(rain, d, view);
            if (!inside)
                continue;
            kinds.running += d.running ? 1 : 0;
            kinds.turned += !d.running && Math.abs(d.turn) > 0.1 ? 1 : 0;
            const cell = [image % DROP_COLUMNS, Math.floor(image / DROP_COLUMNS)];
            const rows = Math.ceil((SHAPES + 1) / DROP_COLUMNS);
            // Two triangles: top left, top right, bottom right; top left, bottom right,
            // bottom left.
            for (const k of [0, 1, 2, 0, 2, 3]) {
                const at = v++ * FLOATS;
                near(mesh.data[at], corners[k][0], 2e-3, `x of corner ${k}`);
                near(mesh.data[at + 1], corners[k][1], 2e-3, `y of corner ${k}`);
                near(mesh.data[at + 2], (cell[0] + (k === 1 || k === 2 ? 1 : 0)) / DROP_COLUMNS, 1e-6, 'u');
                near(mesh.data[at + 3], (cell[1] + (k >= 2 ? 1 : 0)) / rows, 1e-6, 'v');
            }
        }
        equal(mesh.vertices, v, 'vertices: six a drop that shows, no others');
        ok(v / 6 > 100, `${v / 6} drops on the monitor at ${view.x}`);
    }
    ok(kinds.running > 3 && kinds.turned > 50, `${kinds.running} running and ${kinds.turned} turned drops checked`);
});

/* ---------- images ---------- */

test('rain: in drops.png, every drop\'s square has clear edges, so no drop shows a neighbour', () => {
    const image = GdkPixbuf.Pixbuf.new_from_file('extension/modules/rain/images/drops.png');
    const pixels = image.get_pixels(), stride = image.get_rowstride(), cell = image.get_width() / DROP_COLUMNS;
    equal(image.get_height(), cell * Math.ceil((SHAPES + 1) / DROP_COLUMNS), 'rows');
    let most = 0;
    for (let y = 0; y < image.get_height(); y++) {
        for (let x = 0; x < image.get_width(); x++) {
            const u = x % cell, v = y % cell;
            if (Math.min(u, v, cell - 1 - u, cell - 1 - v) < 4)
                most = Math.max(most, pixels[y * stride + x * 4 + 3]);
        }
    }
    equal(most, 0, 'the most alpha within 4 pixels of a square\'s edge');
});

test('rain: the images in the extension are the ones tools/rain-images.js makes', () => {
    for (const {name, width, height, data} of rainImages()) {
        const image = GdkPixbuf.Pixbuf.new_from_file(`extension/modules/rain/images/${name}`);
        same([image.get_width(), image.get_height(), image.get_n_channels()], [width, height, 4], name);
        const pixels = image.get_pixels(), stride = image.get_rowstride();
        let different = 0;
        for (let y = 0; y < height; y++) {
            for (let i = 0; i < width * 4; i++) {
                if (pixels[y * stride + i] !== data[y * width * 4 + i])
                    different++;
            }
        }
        equal(different, 0, `${name}: numbers that differ`);
    }
});
