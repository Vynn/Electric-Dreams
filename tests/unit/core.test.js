// SPDX-License-Identifier: GPL-3.0-or-later
//
// Registry, theme, timebase and context: the parts with no Shell in them.

import {test, ok, equal, same, near, throws} from './harness.js';
import {FakeActor, FakeHost} from './fake-host.js';

import {Registry} from '../../extension/lib/registry.js';
import {Theme} from '../../extension/lib/theme.js';
import {Timebase, canvasFor, placeIn, largestCovered, mulberry32} from '../../extension/lib/timebase.js';
import {createContext} from '../../extension/lib/context.js';

const start = () => {};

/* ---------- registry ---------- */

test('registry: adds a module and lists it by kind', () => {
    const r = new Registry();
    r.register({id: 'sky', kind: 'background', name: 'Sky', start});
    r.register({id: 'time', kind: 'face', name: 'Time', start, modes: ['per-monitor', 'span']});
    equal(r.get('sky').blurb, '', 'blurb defaults to empty');
    same(r.get('sky').modes, ['per-monitor'], 'modes default');
    same(r.list('face').map(m => m.id), ['time']);
    same(r.list().map(m => m.id), ['sky', 'time']);
    ok(Object.isFrozen(r.get('time')), 'stored modules are frozen');
});

test('registry: rejects bad modules', () => {
    const r = new Registry();
    r.register({id: 'sky', kind: 'background', name: 'Sky', start});
    throws(() => r.register(null), /expected an object/);
    throws(() => r.register({id: 'x', kind: 'face', name: 'X'}), /missing "start"/);
    throws(() => r.register({id: 'x', name: 'X', start}), /missing "kind"/);
    throws(() => r.register({id: 'Bad Id', kind: 'face', name: 'X', start}), /bad id/);
    throws(() => r.register({id: 'x', kind: 'overlay', name: 'X', start}), /unknown kind/);
    throws(() => r.register({id: 'x', kind: 'face', name: 'X', start: 1}), /start is not a function/);
    throws(() => r.register({id: 'x', kind: 'face', name: 'X', start, stop: 1}), /stop is not a function/);
    throws(() => r.register({id: 'x', kind: 'face', name: 'X', start, modes: ['tiled']}), /bad modes/);
    throws(() => r.register({id: 'sky', kind: 'background', name: 'Again', start}), /duplicate/);
});

/* ---------- theme ---------- */

test('theme: shares values with watchers until they stop', () => {
    const t = new Theme();
    const seen = [];
    const stop = t.watch(v => seen.push(v.accent));
    t.set({accent: [1, 0, 0]});
    stop();
    t.set({accent: [0, 1, 0]});
    same(seen, [[1, 0, 0]]);
    same(t.get('accent'), [0, 1, 0]);
    equal(t.watcherCount, 0);
});

/* ---------- timebase ---------- */

test('timebase: time counts from the start', () => {
    const host = new FakeHost();
    host.advance(5000);
    const tb = new Timebase({now: () => host.now(), seed: 1});
    equal(tb.time(), 0);
    host.advance(2500);
    near(tb.time(), 2.5);
});

test('timebase: the same key gives the same sequence, another key another', () => {
    const tb = new Timebase({now: () => 0, seed: 1234});
    const a = tb.rng('aurora');
    const b = tb.rng('aurora');
    const c = tb.rng('clock');
    const seqA = [a(), a(), a()];
    same([b(), b(), b()], seqA);
    ok(c() !== seqA[0], 'another key differs');
    ok(seqA.every(v => v >= 0 && v < 1), 'numbers are from 0 to 1');
    const other = new Timebase({now: () => 0, seed: 99}).rng('aurora');
    ok(other() !== seqA[0], 'another seed differs');
});

test('timebase: mulberry32 spreads over 0 to 1', () => {
    const r = mulberry32(7);
    let low = 0;
    for (let i = 0; i < 10000; i++) {
        if (r() < 0.5)
            low++;
    }
    ok(low > 4800 && low < 5200, `about half below 0.5, got ${low}`);
});

test('timebase: the canvas is the box around the monitors', () => {
    const monitors = [
        {x: 0, y: 200, width: 1920, height: 1080},
        {x: 1920, y: 0, width: 2560, height: 1440},
    ];
    const canvas = canvasFor(monitors);
    same(canvas, {x: 0, y: 0, width: 4480, height: 1440});
    same(placeIn(canvas, monitors[0]), {x: 0, y: 200, width: 4480, height: 1440});
    same(placeIn(canvas, monitors[1]), {x: 1920, y: 0, width: 4480, height: 1440});
    same(canvasFor([]), {x: 0, y: 0, width: 0, height: 0});
});

// The layouts of design/spanning.html, in logical pixels, primary first where it matters.
const rect = (x, y, width, height, primary = false) => ({x, y, width, height, primary});
const LAYOUTS = {
    one: [rect(0, 0, 1920, 1080, true)],
    two: [rect(0, 0, 1920, 1080, true), rect(1920, 0, 1920, 1080)],
    three: [rect(0, 0, 1920, 1080), rect(1920, 0, 1920, 1080, true), rect(3840, 0, 1920, 1080)],
    mixed: [rect(0, 0, 2560, 1440, true), rect(2560, 0, 1920, 1080)],
    mixedMid: [rect(0, 0, 2560, 1440, true), rect(2560, 180, 1920, 1080)],
    portrait: [rect(0, 0, 1080, 1920), rect(1080, 420, 1920, 1080, true)],
    laptop: [rect(0, 0, 3440, 1440, true), rect(760, 1440, 1920, 1200)],
};
const covered = ms => {
    const r = largestCovered(ms, ms.find(m => m.primary));
    return [r.x, r.y, r.width, r.height];
};

test('timebase: the largest covered area on the study\'s layouts', () => {
    same(covered(LAYOUTS.one), [0, 0, 1920, 1080]);
    same(covered(LAYOUTS.two), [0, 0, 3840, 1080]);
    same(covered(LAYOUTS.three), [0, 0, 5760, 1080]);
    same(covered(LAYOUTS.mixed), [0, 0, 4480, 1080], 'the strip both share beats the 1440p alone');
    same(covered(LAYOUTS.mixedMid), [0, 180, 4480, 1080]);
    same(covered(LAYOUTS.portrait), [0, 420, 3000, 1080]);
    same(covered(LAYOUTS.laptop), [760, 0, 1920, 2640], 'a column through both (kept, 2026-12-18)');
});

test('timebase: the covered area never has a gap; a tie goes to the primary', () => {
    // Offset monitors: the strip they share is bigger than either.
    same(covered([rect(0, 0, 1920, 1080), rect(1920, 500, 1920, 1080)]), [0, 500, 3840, 580]);
    // Two equal monitors with a gap between: never across the gap.
    const apart = [rect(0, 0, 1000, 1000), rect(2000, 0, 1000, 1000)];
    same(covered(apart), [0, 0, 1000, 1000], 'no primary: the first found');
    apart[1].primary = true;
    same(covered(apart), [2000, 0, 1000, 1000], 'the primary\'s');
    same(largestCovered([]), {x: 0, y: 0, width: 0, height: 0});
});

/* ---------- context ---------- */

function makeContext(host, extra = {}) {
    const layer = new FakeActor('layer');
    return createContext({
        host,
        timebase: new Timebase({now: () => host.now(), seed: 42}),
        theme: new Theme(),
        motion: {reduced: false, speed: 1},
        moduleId: 'test',
        surface: {actor: layer, width: 100, height: 100},
        ...extra,
    });
}

test('context: timers run until dispose, then nothing is left', () => {
    const host = new FakeHost();
    const {ctx, dispose, live} = makeContext(host);
    let ticks = 0;
    let once = 0;
    let never = 0;
    ctx.every(100, () => ticks++);
    ctx.after(50, () => once++);
    ctx.after(10000, () => never++);
    host.advance(350);
    equal(ticks, 3, 'every 100 ms');
    equal(once, 1, 'after 50 ms');
    equal(live(), 2, 'the repeating timer and the long one');
    dispose();
    equal(live(), 0, 'nothing held after dispose');
    equal(host.live.timers, 0, 'no timers left in the host');
    host.advance(20000);
    equal(ticks, 3, 'no ticks after dispose');
    equal(never, 0);
});

test('context: a timer can be cancelled early, once', () => {
    const host = new FakeHost();
    const {ctx, dispose, live} = makeContext(host);
    let fired = 0;
    const cancel = ctx.after(100, () => fired++);
    cancel();
    cancel();
    host.advance(200);
    equal(fired, 0);
    equal(live(), 0);
    dispose();
});

test('context: signals disconnect on dispose', () => {
    const host = new FakeHost();
    const {ctx, dispose} = makeContext(host);
    const emitter = new FakeActor('emitter');
    let calls = 0;
    ctx.on(emitter, 'changed', () => calls++);
    emitter.emit('changed');
    dispose();
    emitter.emit('changed');
    equal(calls, 1);
    equal(emitter.handlerCount, 0);
});

test('context: onStop runs once, newest first, and a failing one does not stop the rest', () => {
    const host = new FakeHost();
    const {ctx, dispose} = makeContext(host);
    const order = [];
    ctx.onStop(() => order.push('first'));
    ctx.onStop(() => {
        throw new Error('expected in this test');
    });
    ctx.onStop(() => order.push('third'));
    dispose();
    dispose();
    same(order, ['third', 'first']);
});

test('context: nothing can be added after dispose', () => {
    const host = new FakeHost();
    const {ctx, dispose, live} = makeContext(host);
    dispose();
    ctx.after(10, () => {});
    ctx.every(10, () => {});
    ctx.frame(() => {});
    ctx.on(new FakeActor('x'), 'changed', () => {});
    ctx.theme.watch(() => {});
    ctx.onStop(() => {});
    ctx.ease(new FakeActor('y'), {opacity: 0, duration: 10});
    equal(live(), 0);
    same(host.live, {timers: 0, frames: 0, eases: 0, layers: 0});
});

test('context: random gives the same sequence for the same module', () => {
    const host = new FakeHost();
    const one = makeContext(host);
    const two = makeContext(host);
    const other = makeContext(host, {moduleId: 'other'});
    const a = [one.ctx.random(), one.ctx.random()];
    same([two.ctx.random(), two.ctx.random()], a);
    ok(other.ctx.random() !== a[0]);
});

test('context: motion and time', () => {
    const host = new FakeHost();
    const {ctx} = makeContext(host, {motion: {reduced: true, speed: 0.4}});
    same(ctx.motion, {reduced: true, speed: 0.4});
    equal(ctx.reducedMotion, true);
    host.advance(1500);
    near(ctx.time(), 1.5);
    const plain = makeContext(host, {motion: undefined}).ctx;
    same(plain.motion, {reduced: false, speed: 1});
});

test('context: frame callbacks, capped at 30 a second, stop on dispose', () => {
    const host = new FakeHost();
    const {ctx, dispose} = makeContext(host);
    let all = 0;
    let capped = 0;
    let lastDt = -1;
    ctx.frame(() => all++);
    ctx.frame(dt => {
        capped++;
        lastDt = dt;
    }, {fps: 30});
    host.advance(1000);
    ok(all >= 59 && all <= 60, `about 60 frames, got ${all}`);
    ok(capped >= 29 && capped <= 31, `about 30 calls, got ${capped}`);
    near(lastDt, 1 / 30, 0.002, 'dt between capped calls');
    dispose();
    equal(host.live.frames, 0);
    host.advance(1000);
    ok(all <= 60);
});

// Two copies of one module, on monitors whose frames come 8 ms apart.
function twoCopies(host, shared) {
    const copies = [0, 8].map(phase => {
        const actor = new FakeActor(`layer ${phase}`);
        host.framePhase(actor, phase);
        const made = makeContext(host, {surface: {actor, width: 100, height: 100, shared: shared()}});
        return {...made, times: []};
    });
    return copies;
}

test('context: copies of one module draw the same moments, one monitor\'s frame apart at most', () => {
    const host = new FakeHost();
    const shared = {};
    const [a, b] = twoCopies(host, () => shared);
    for (const copy of [a, b])
        copy.ctx.frame((_dt, t) => copy.times.push(t), {fps: 30});
    host.advance(1000);
    ok(a.times.length >= 29 && a.times.length <= 31, `about 30 calls, got ${a.times.length}`);
    const n = Math.min(a.times.length, b.times.length);
    ok(n >= 29, `both draw, got ${a.times.length} and ${b.times.length}`);
    same(b.times.slice(0, n), a.times.slice(0, n));
});

test('context: without a shared clock, copies draw different moments (the seam stutter)', () => {
    const host = new FakeHost();
    const [a, b] = twoCopies(host, () => ({}));
    for (const copy of [a, b])
        copy.ctx.frame((_dt, t) => copy.times.push(t), {fps: 30});
    host.advance(1000);
    ok(a.times.every(t => !b.times.includes(t)), 'no moment in common');
});

test('context: the frame rate can change while it runs', () => {
    const host = new FakeHost();
    const {ctx} = makeContext(host);
    let fps = 30;
    let calls = 0;
    ctx.frame(() => calls++, {fps: () => fps});
    host.advance(1000);
    ok(calls >= 29 && calls <= 31, `about 30 calls, got ${calls}`);
    fps = 60;
    calls = 0;
    host.advance(1000);
    ok(calls >= 59 && calls <= 60, `about 60 calls, got ${calls}`);
});

test('context: ease callbacks are dropped once the module stops', () => {
    const host = new FakeHost();
    const {ctx, dispose} = makeContext(host);
    const actor = new FakeActor('digit');
    let done = 0;
    ctx.ease(actor, {opacity: 0, duration: 100, onComplete: () => done++});
    host.advance(150);
    equal(done, 1);
    equal(actor.opacity, 0);
    ctx.ease(actor, {opacity: 255, duration: 100, onComplete: () => done++});
    dispose();
    host.advance(150);
    equal(done, 1, 'no callback after dispose');
});

test('context: theme watchers stop on dispose', () => {
    const host = new FakeHost();
    const theme = new Theme();
    const {ctx, dispose} = makeContext(host, {theme});
    const seen = [];
    ctx.theme.watch(v => seen.push(v.accent[0]));
    ctx.theme.set({accent: [0.5, 0, 0]});
    equal(ctx.theme.get('accent')[0], 0.5);
    dispose();
    theme.set({accent: [1, 0, 0]});
    ctx.theme.set({accent: [0, 0, 0]});
    same(seen, [0.5]);
    equal(theme.watcherCount, 0);
    equal(theme.get('accent')[0], 1, 'a stopped module cannot set values');
});
