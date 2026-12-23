// SPDX-License-Identifier: GPL-3.0-or-later
//
// Track and scene: modules shown on every monitor, cross-fades, cycling, hot-plug,
// spanning, failures, and nothing left behind.

import {test, ok, equal, same} from './harness.js';
import {FakeActor, FakeHost} from './fake-host.js';

import {Registry} from '../../extension/lib/registry.js';
import {Scene} from '../../extension/lib/scene.js';
import {Timebase} from '../../extension/lib/timebase.js';

// A module that records what it does and holds a timer and a frame callback, so tests
// can see that stopping it removes them.
function recorder(id, kind, log) {
    return {
        id,
        kind,
        name: id,
        start(ctx, surface) {
            log.push(`start ${id} ${surface.monitor}`);
            ctx.every(1000, () => {});
            ctx.frame(() => {});
            ctx.onStop(() => log.push(`stop ${id} ${surface.monitor}`));
        },
    };
}

function setup({monitors = 2, layers, modules, motion, mode} = {}) {
    const host = new FakeHost();
    const log = [];
    const registry = new Registry();
    // Each an [id, kind] to record, or a whole module.
    for (const m of modules ?? [['sky', 'background'], ['sea', 'background'], ['time', 'face']])
        registry.register(Array.isArray(m) ? recorder(...m, log) : m);
    const errors = [];
    const scene = new Scene({
        registry,
        host,
        timebase: new Timebase({now: () => host.now(), seed: 1}),
        motion: motion ?? {reduced: false, speed: 1},
        mode,
        layers: layers ?? [
            {kind: 'background', ids: ['sky', 'sea'], cycleSeconds: 0},
            {kind: 'face', ids: ['time'], cycleSeconds: 0},
        ],
        onError: (id, e) => errors.push(`${id}: ${e.message}`),
    });
    const stage = new FakeActor('stage');
    const makeMonitors = n => Array.from({length: n}, (_, i) => {
        const actor = new FakeActor(`monitor-${i}`);
        stage.add_child(actor);
        return {actor, x: i * 1920, y: 0, width: 1920, height: 1080, monitor: i, primary: i === 1};
    });
    return {host, log, registry, scene, errors, makeMonitors, mons: makeMonitors(monitors)};
}

test('scene: starts the first background and face on every monitor, background below', () => {
    const {scene, log, mons, host} = setup();
    scene.setSurfaces(mons);
    scene.start();
    same(log, ['start sky 0', 'start sky 1', 'start time 0', 'start time 1']);
    for (const m of mons) {
        same(m.actor.children.map(c => c.name), ['electric-dreams-background', 'electric-dreams-face']);
        equal(m.actor.children[0].children[0].name, 'electric-dreams-sky');
        equal(m.actor.children[0].children[0].opacity, 255, 'the first one shows at once');
    }
    same(scene.tracks.map(t => t.current), ['sky', 'time']);
    equal(host.live.layers, 8, 'two slots and two module layers per monitor');
});

test('scene: modules get the monitor, its place in the canvas, the covered area and the primary', () => {
    const {scene, mons, registry} = setup({modules: []});
    const seen = [];
    registry.register({
        id: 'probe', kind: 'background', name: 'probe',
        start(_ctx, surface) {
            seen.push([surface.monitor, surface.width, surface.canvas.x, surface.canvas.width]);
            same(surface.area, {x: 0, y: 0, width: 3840, height: 1080});
            same(surface.primary, {x: 1920, y: 0, width: 1920, height: 1080});
        },
    });
    // Monitors whose box doesn't start at 0: everything comes in canvas coordinates.
    for (const m of mons)
        m.x -= 1920;
    scene.setSurfaces(mons);
    scene.tracks[0].show('probe', {fade: false});
    same(seen, [[0, 1920, 0, 3840], [1, 1920, 1920, 3840]]);
});

test('track: a spanning scene spans the modules that can; copies share one object', () => {
    const {scene, mons, registry} = setup({modules: []});
    const seen = [];
    const probe = (id, modes) => registry.register({
        id, kind: 'background', name: id, modes,
        start(_ctx, surface) {
            seen.push([id, surface.mode, surface.shared]);
        },
    });
    probe('spans', ['per-monitor', 'span']);
    probe('own', undefined);
    scene.setSurfaces(mons);
    scene.tracks[0].show('spans', {fade: false});
    scene.tracks[0].show('own', {fade: false});
    same(seen.map(([id, mode]) => `${id} ${mode}`),
        ['spans span', 'spans span', 'own per-monitor', 'own per-monitor']);
    ok(seen[0][2] === seen[1][2], 'one shared object for both copies');
    ok(seen[0][2] !== seen[2][2], 'another for another module');
    seen.length = 0;
    scene.setSurfaces(mons);
    ok(seen.length === 2 && seen[0][2] === seen[1][2], 'a new one after a hot-plug');
});

test('scene: per-monitor mode keeps every module to its own monitor', () => {
    const {scene, mons, registry} = setup({modules: [], mode: 'per-monitor'});
    const modes = [];
    registry.register({
        id: 'spans', kind: 'background', name: 'spans', modes: ['per-monitor', 'span'],
        start(_ctx, surface) {
            modes.push(surface.mode);
        },
    });
    scene.setSurfaces(mons);
    scene.tracks[0].show('spans', {fade: false});
    same(modes, ['per-monitor', 'per-monitor']);
});

test('track: cross-fades, then the old module is gone', () => {
    const {scene, log, mons, host} = setup();
    scene.setSurfaces(mons);
    scene.start();
    log.length = 0;
    const bg = scene.tracks[0];
    ok(bg.next());
    equal(bg.current, 'sea');
    equal(mons[0].actor.children[0].children.length, 2, 'both while fading');
    host.advance(1300);
    equal(mons[0].actor.children[0].children.length, 1, 'one after the fade');
    equal(mons[0].actor.children[0].children[0].name, 'electric-dreams-sea');
    same(log, ['start sea 0', 'start sea 1', 'stop sky 0', 'stop sky 1']);
});

test('track: cycles on a timer and wraps round', () => {
    const {scene, mons, host} = setup({
        layers: [{kind: 'background', ids: ['sky', 'sea'], cycleSeconds: 10}],
    });
    scene.setSurfaces(mons);
    scene.start();
    const bg = scene.tracks[0];
    host.advance(9000);
    equal(bg.current, 'sky');
    host.advance(2000);
    equal(bg.current, 'sea');
    host.advance(10000);
    equal(bg.current, 'sky', 'back to the first');
    bg.setCycle(0);
    host.advance(60000);
    equal(bg.current, 'sky', 'cycling off stays put');
});

test('track: one module never cycles; reduced motion doubles the fade', () => {
    const {scene, mons, host} = setup({
        layers: [{kind: 'background', ids: ['sky'], cycleSeconds: 5}],
        motion: {reduced: true, speed: 0.4},
    });
    scene.setSurfaces(mons);
    scene.start();
    host.advance(20000);
    equal(scene.tracks[0].current, 'sky');
    const timers = host.live.timers;
    ok(timers === 2 || timers === 3, `only the modules' own timers, one per monitor, and the beat's: ${timers}`);
    scene.tracks[0].show('sea');
    equal(host.fades[0].ms, 2400);
});

test('track: a module that fails on one monitor is skipped; the previous one stays', () => {
    const {scene, mons, registry, errors, host, log} = setup();
    let calls = 0;
    registry.register({
        id: 'broken', kind: 'background', name: 'broken',
        start(ctx) {
            ctx.every(500, () => {});
            if (++calls === 2)
                throw new Error('boom on the second monitor');
        },
    });
    scene.setSurfaces(mons);
    scene.start();
    const before = host.live;
    log.length = 0;
    equal(scene.tracks[0].show('broken'), false);
    same(errors, ['broken: boom on the second monitor']);
    equal(scene.tracks[0].current, 'sky');
    same(host.live, before, 'the failed copies left nothing');
    same(log, [], 'sky kept running');
});

test('track: when the first module fails to start, or fails on new monitors, another shows', () => {
    let fails = true;
    const moody = {
        id: 'moody', kind: 'background', name: 'moody',
        start() {
            if (fails)
                throw new Error('not today');
        },
    };
    const {scene, mons, makeMonitors, errors} = setup({
        modules: [moody, ['sea', 'background']],
        layers: [{kind: 'background', ids: ['moody', 'sea'], cycleSeconds: 0}],
    });
    const [track] = scene.tracks;
    scene.setSurfaces(mons);
    scene.start();
    equal(track.current, 'sea');
    same(errors, ['moody: not today']);
    fails = false;
    track.show('moody', {fade: false});
    equal(track.current, 'moody');
    fails = true;
    scene.setSurfaces(makeMonitors(3));
    equal(track.current, 'sea', 'and after a hot-plug');
});

test('track: a module of the wrong kind is refused', () => {
    const {scene, mons} = setup();
    scene.setSurfaces(mons);
    let message = '';
    try {
        scene.tracks[0].show('time');
    } catch (e) {
        message = e.message;
    }
    ok(/no background module "time"/.test(message), message);
});

test('scene: hot-plug restarts the modules on the new monitors', () => {
    const {scene, log, mons, makeMonitors, host} = setup();
    scene.setSurfaces(mons);
    scene.start();
    scene.tracks[0].next(); // mid-fade when the monitors change
    log.length = 0;
    const three = makeMonitors(3);
    scene.clearSurfaces();
    for (const m of mons)
        equal(m.actor.children.length, 0, 'old monitors emptied first');
    scene.setSurfaces(three);
    same(scene.tracks.map(t => t.current), ['sea', 'time']);
    ok(log.includes('stop sky 0') && log.includes('stop sea 1'), 'old copies stopped');
    ok(log.includes('start sea 2') && log.includes('start time 2'), 'started on the new monitor');
    equal(host.live.layers, 12, 'two slots and two layers on each of three monitors');
});

test('scene: after a hot-plug the picture fades back in; not when it first shows', () => {
    const {scene, mons, makeMonitors, host} = setup();
    scene.setSurfaces(mons);
    scene.start();
    for (const m of mons)
        ok(m.actor.children.every(slot => slot.opacity === 255), 'the overlay fades in the first time');
    equal(host.fades.length, 0);
    const three = makeMonitors(3);
    scene.clearSurfaces();
    scene.setSurfaces(three);
    const slots = three.flatMap(m => m.actor.children);
    equal(slots.length, 6);
    ok(slots.every(slot => slot.opacity === 0), 'every slot starts clear');
    ok(host.fades.length === 6 && host.fades.every(f => f.opacity === 255 && f.ms === 1200), 'and fades in over 1.2 s');
    equal(three[0].actor.children[0].children[0].opacity, 255, 'the modules themselves show at once');
    host.advance(1300);
    ok(slots.every(slot => slot.opacity === 255));
});

test('scene: with reduced motion the fade back in takes twice as long', () => {
    const {scene, mons, host} = setup({motion: {reduced: true, speed: 0.4}});
    scene.setSurfaces(mons);
    scene.start();
    scene.setSurfaces(mons);
    ok(host.fades.length === 4 && host.fades.every(f => f.ms === 2400));
});

test('scene: destroy leaves nothing behind', () => {
    const {scene, mons, host} = setup({
        layers: [
            {kind: 'background', ids: ['sky', 'sea'], cycleSeconds: 30},
            {kind: 'face', ids: ['time'], cycleSeconds: 0},
        ],
    });
    scene.setSurfaces(mons);
    scene.start();
    scene.tracks[0].next(); // a fade in progress, and a cycle timer
    scene.destroy();
    same(host.live, {timers: 0, frames: 0, eases: 0, layers: 0});
    for (const m of mons)
        equal(m.actor.children.length, 0);
    scene.destroy(); // twice is harmless
});

test('scene: modules share the theme', () => {
    const {scene, mons, registry} = setup({modules: []});
    const seen = [];
    registry.register({
        id: 'glow', kind: 'background', name: 'glow',
        start(ctx) {
            ctx.theme.set({accent: [0.2, 0.4, 0.6]});
        },
    });
    registry.register({
        id: 'face', kind: 'face', name: 'face',
        start(ctx) {
            seen.push(ctx.theme.get('accent'));
        },
    });
    scene.setSurfaces(mons.slice(0, 1));
    scene.tracks[0].show('glow', {fade: false});
    scene.tracks[1].show('face', {fade: false});
    same(seen, [[0.2, 0.4, 0.6]]);
});
