// SPDX-License-Identifier: GPL-3.0-or-later
//
// Headless smoke test. gnome-shell-test-tool runs it inside GNOME Shell (see
// tests/shell/run-shell-test.sh). Not shipped in the extension zip, and the extension
// has no test hooks: this script uses Shell's own objects and settings, and reads how
// many drops the Rain's mesh drew.
//
// Checks, in order: the saver appears after the idle delay, with the Aurora background
// and the Clock face on every monitor; a second monitor of another size, added while it
// shows, gets both layers too and the picture fades back in, and then a pick on either
// finds the overlay's empty top actor; removing that monitor leaves one again; activity
// closes it; the next time it shows, the background is the Rain, or the Aurora again
// where drawing isn't hardware-accelerated, as in CI; disabling
// the extension while it shows tears everything down; enabling it again works, from the
// Aurora. run-shell-test.sh also fails the run if a shader fails to compile.
// Last, since the saver leaves the Rain out in CI: the extension's own Rain module, run by
// its own scene on a small actor, so its shader and its drawing run on 50.1 and 51.0.
// The second monitor is Mutter's test monitor (MetaTest.TestMonitor, from Mutter's test
// library), as GNOME Shell's own tests/shell/multiMonitor.js adds one; the same in
// 50.1 and 51.0. The headless session starts with one 1280x720 monitor.
// No pointer checks: a headless Shell starts with the pointer already hidden (seen in
// CI on 50.1 and 51.0), so they passed whatever the extension did. Pointer hiding is a
// manual test (5a in docs/manual-tests.md).
// Any thrown error fails the run: js/ui/scripting.js logs "Script failed" and Shell
// exits with an error code.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import MetaTest from 'gi://MetaTest';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = 'electric-dreams@vynn.github.io';
const OVERLAY_NAME = 'electric-dreams-overlay'; // as in extension/lib/overlay.js
const IDLE_DELAY = 10; // seconds, the schema's minimum
const SHOW_TIMEOUT = IDLE_DELAY + 20;
const CLOSE_TIMEOUT = 5;

// js/ui/scripting.js reads METRICS after run(); nothing is measured here.
export const METRICS = {};

// The overlay is a direct child of uiGroup (Main.layoutManager.addTopChrome).
function overlayShowing() {
    return Main.layoutManager.uiGroup.get_children().some(a => a.name === OVERLAY_NAME);
}

// The overlay's monitor actors: all its children but the empty one on top (lib/overlay.js).
function monitorActors() {
    const overlay = Main.layoutManager.uiGroup.get_children().find(a => a.name === OVERLAY_NAME);
    return overlay.get_children().filter(a => a.style_class === 'electric-dreams-monitor');
}

// What a pick in the middle of every monitor finds. ok: the overlay's empty actor on
// top (lib/overlay.js) on all of them, which keeps Clutter from working through every
// actor under it. found and box, for the log: what each pick found, and the top actor's
// box. clutter_stage_get_actor_at_pos, the same in 50.0, 50.1 and 51.0.
function pickTop() {
    const overlay = Main.layoutManager.uiGroup.get_children().find(a => a.name === OVERLAY_NAME);
    const top = overlay.get_last_child();
    const found = Main.layoutManager.monitors.map(m => global.stage.get_actor_at_pos(
        Clutter.PickMode.REACTIVE, m.x + m.width / 2, m.y + m.height / 2));
    const name = a => {
        if (a === top)
            return 'the top actor';
        return a ? [a.constructor.name, a.name, a.style_class].filter(Boolean).join(' ') : 'nothing';
    };
    const box = top.get_allocation_box();
    return {ok: found.every(a => a === top), found: found.map(name), box: [box.x1, box.y1, box.x2, box.y2]};
}

// The module layers on each monitor actor of the overlay (see lib/scene.js and
// lib/track.js for the names).
function moduleLayers() {
    return monitorActors().map(monitor => monitor.get_children()
        .flatMap(slot => slot.get_children().map(layer => layer.name)));
}

// The opacity of every slot (a background, a face) on every monitor actor.
function slotOpacities() {
    return monitorActors().flatMap(monitor => monitor.get_children().map(slot => slot.opacity));
}

const bothLayers = (layers, background) => layers.every(names =>
    names.length === 2 && names[0] === `electric-dreams-${background}` && names[1] === 'electric-dreams-clock');

// Resolves after the next 'monitors-changed', once every handler (the overlay's too) ran.
function monitorsChanged() {
    return new Promise(resolve => {
        const id = Main.layoutManager.connect('monitors-changed', () => {
            Main.layoutManager.disconnect(id);
            resolve();
        });
    });
}

function check(what, ok) {
    if (!ok)
        throw new Error(`Check failed: ${what}`);
}

async function waitFor(what, test, seconds) {
    for (let waited = 0; waited < seconds * 1000; waited += 250) {
        if (test())
            return;
        // Polling on purpose: each wait depends on the one before.
        // eslint-disable-next-line no-await-in-loop
        await Scripting.sleep(250);
    }
    throw new Error(`Timed out after ${seconds} s waiting for: ${what}`);
}

// Stands in for a key press: there is no real input in a headless session. Mutter only
// accepts this call when MUTTER_DEBUG_RESET_IDLETIME is set in Shell's environment
// (src/backends/meta-idle-manager.c). Asynchronous on purpose: the D-Bus service lives
// in this same process, so a blocking call would wait on itself.
function resetIdletime() {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call('org.gnome.Mutter.IdleMonitor',
            '/org/gnome/Mutter/IdleMonitor/Core', 'org.gnome.Mutter.IdleMonitor',
            'ResetIdletime', null, null, Gio.DBusCallFlags.NONE, -1, null,
            (connection, result) => {
                try {
                    connection.call_finish(result);
                    resolve();
                } catch (e) {
                    reject(e);
                }
            });
    });
}

// Runs the extension's Rain on a small actor for a while, and checks that it rains.
async function drawRain(extension) {
    const load = path => import(`${extension.dir.get_uri()}/${path}`);
    const {Registry} = await load('lib/registry.js');
    const {Scene} = await load('lib/scene.js');
    const {Timebase} = await load('lib/timebase.js');
    const {createHost} = await load('lib/host.js');
    const {default: rain} = await load('modules/rain/module.js');

    const [width, height] = [480, 270];
    const actor = new St.Widget({name: 'smoke-rain', width, height});
    Main.layoutManager.uiGroup.add_child(actor);
    const registry = new Registry();
    registry.register(rain);
    const host = createHost();
    const errors = [];
    const scene = new Scene({
        registry, host,
        timebase: new Timebase({now: () => host.now(), seed: 1}),
        motion: {reduced: false, speed: 1},
        layers: [{kind: 'background', ids: ['rain'], cycleSeconds: 0}],
        onError: (id, e) => errors.push(`${id}: ${e.message}\n${e.stack}`),
    });
    scene.setSurfaces([{actor, x: 0, y: 0, width, height, monitor: 0, primary: true}]);
    scene.start();
    check(`the Rain starts: ${errors.join()}`, scene.tracks[0].current === 'rain');

    // Slot, module layer, water layer, then the trails' actor and the drops' (water.js).
    // The drops' actor draws them as one mesh, six vertices a drop (mesh.js); this reads
    // how many it drew last.
    const [water] = actor.get_first_child().get_first_child().get_children();
    const [, drops] = water.get_children();
    const falling = () => drops._mesh.vertices / 6;
    check('it starts on dry glass', falling() === 0);
    await waitFor('drops on the glass', () => falling() > 50, 30);
    console.log(`smoke: ${falling()} drops on the glass`);
    // Long enough for spots and streaks to be drawn as well.
    await Scripting.sleep(5000);

    scene.destroy();
    check('it leaves nothing on its actor', actor.get_n_children() === 0);
    actor.destroy();
}

export async function run() {
    // Shell's test helper opens test windows, which this test doesn't use, and leaves by
    // itself after 30 seconds without any (src/shell-perf-helper.c, 50.1 and 51.0). At the
    // end Shell asks it to leave, and exits with status 1 if it has gone already, so any
    // test longer than that failed after passing (CI run 50761669852). With this, Shell
    // doesn't ask.
    await Scripting.disableHelperAutoExit();
    await Scripting.waitLeisure();

    const extension = Main.extensionManager.lookup(UUID);
    if (!extension?.stateObj)
        throw new Error(`${UUID} isn't loaded and enabled`);
    extension.stateObj.getSettings().set_uint('idle-delay', IDLE_DELAY);

    console.log('smoke: waiting for the saver');
    await waitFor('the saver to show', overlayShowing, SHOW_TIMEOUT);
    const layers = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(layers)}`);
    check('Aurora and Clock on every monitor', layers.length > 0 && bothLayers(layers, 'aurora'));
    // Long enough for the shader to draw and the clock to tick a few times.
    await Scripting.sleep(3000);

    console.log('smoke: adding a second monitor of another size while the saver shows');
    let changed = monitorsChanged();
    const second = MetaTest.TestMonitor.new(global.context, 1920, 1080, 60.0);
    await changed;
    check('the saver still shows after a monitor is added', overlayShowing());
    const two = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(two)}`);
    check('Aurora and Clock on both monitors', two.length === 2 && bothLayers(two, 'aurora'));
    check('the picture fades back in', slotOpacities().some(o => o < 255));
    // The fade is 1.2 s; 2.4 s with reduced motion.
    await Scripting.sleep(3000);
    check('the picture is fully back', slotOpacities().every(o => o === 255));
    // Only now: right after the monitor was added, the pick missed the top actor on both
    // versions (CI run 51719124737), probably before Clutter had laid out and drawn with
    // it. Shell picks for the pointer after a drawn frame, which is what this checks.
    const pick = pickTop();
    console.log(`smoke: a pick in each monitor's middle finds ${JSON.stringify(pick.found)}; the top actor's box ${JSON.stringify(pick.box)}`);
    check('a pick on either monitor finds the empty actor on top', pick.ok);

    console.log('smoke: removing it again');
    changed = monitorsChanged();
    second.destroy();
    await changed;
    check('the saver still shows after the monitor is removed', overlayShowing());
    const back = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(back)}`);
    check('Aurora and Clock on the one monitor left', back.length === 1 && bothLayers(back, 'aurora'));
    await Scripting.sleep(1000);

    console.log('smoke: simulating activity');
    await resetIdletime();
    await waitFor('the saver to close after activity', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: disabling while the saver shows');
    await waitFor('the saver to show again', overlayShowing, SHOW_TIMEOUT);
    const next = global.backend.is_rendering_hardware_accelerated() ? 'rain' : 'aurora';
    const again = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(again)}`);
    check(`${next} and Clock the second time`, bothLayers(again, next));
    Main.extensionManager.disableExtension(UUID);
    await waitFor('the saver to be gone after disable', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: enabling again');
    Main.extensionManager.enableExtension(UUID);
    await waitFor('the saver to show after enable', overlayShowing, SHOW_TIMEOUT);
    check('from the Aurora again', bothLayers(moduleLayers(), 'aurora'));
    Main.extensionManager.disableExtension(UUID);
    await waitFor('the saver to be gone at the end', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: the Rain on its own');
    await drawRain(extension);

    console.log('smoke: passed');
}
