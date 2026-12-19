// SPDX-License-Identifier: GPL-3.0-or-later
//
// Headless smoke test. gnome-shell-test-tool runs it inside GNOME Shell (see
// tests/shell/run-shell-test.sh). Not shipped in the extension zip, and the extension
// has no test hooks: this script only uses Shell's own objects and settings.
//
// Checks, in order: the saver appears after the idle delay, with the Aurora background
// and the Clock face on every monitor; a second monitor of another size, added while it
// shows, gets both layers too, and the picture fades back in; removing that monitor
// leaves one again; activity closes it; disabling the extension while it shows tears
// everything down; enabling it again works. run-shell-test.sh also fails the run if a
// shader fails to compile.
// The second monitor is Mutter's test monitor (MetaTest.TestMonitor, from Mutter's test
// library), as GNOME Shell's own tests/shell/multiMonitor.js adds one; the same in
// 50.1 and 51.0. The headless session starts with one 1280x720 monitor.
// No pointer checks: a headless Shell starts with the pointer already hidden (seen in
// CI on 50.1 and 51.0), so they passed whatever the extension did. Pointer hiding is a
// manual test (5a in docs/manual-tests.md).
// Any thrown error fails the run: js/ui/scripting.js logs "Script failed" and Shell
// exits with an error code.

import Gio from 'gi://Gio';
import MetaTest from 'gi://MetaTest';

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

// The module layers on each monitor actor of the overlay (see lib/scene.js and
// lib/track.js for the names).
function moduleLayers() {
    const overlay = Main.layoutManager.uiGroup.get_children().find(a => a.name === OVERLAY_NAME);
    return overlay.get_children().map(monitor => monitor.get_children()
        .flatMap(slot => slot.get_children().map(layer => layer.name)));
}

// The opacity of every slot (a background, a face) on every monitor actor.
function slotOpacities() {
    const overlay = Main.layoutManager.uiGroup.get_children().find(a => a.name === OVERLAY_NAME);
    return overlay.get_children().flatMap(monitor => monitor.get_children().map(slot => slot.opacity));
}

const bothLayers = layers => layers.every(names =>
    names.length === 2 && names[0] === 'electric-dreams-aurora' && names[1] === 'electric-dreams-clock');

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

export async function run() {
    await Scripting.waitLeisure();

    const extension = Main.extensionManager.lookup(UUID);
    if (!extension?.stateObj)
        throw new Error(`${UUID} isn't loaded and enabled`);
    extension.stateObj.getSettings().set_uint('idle-delay', IDLE_DELAY);

    console.log('smoke: waiting for the saver');
    await waitFor('the saver to show', overlayShowing, SHOW_TIMEOUT);
    const layers = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(layers)}`);
    check('Aurora and Clock on every monitor', layers.length > 0 && bothLayers(layers));
    // Long enough for the shader to draw and the clock to tick a few times.
    await Scripting.sleep(3000);

    console.log('smoke: adding a second monitor of another size while the saver shows');
    let changed = monitorsChanged();
    const second = MetaTest.TestMonitor.new(global.context, 1920, 1080, 60.0);
    await changed;
    check('the saver still shows after a monitor is added', overlayShowing());
    const two = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(two)}`);
    check('Aurora and Clock on both monitors', two.length === 2 && bothLayers(two));
    check('the picture fades back in', slotOpacities().some(o => o < 255));
    // The fade is 1.2 s; 2.4 s with reduced motion.
    await Scripting.sleep(3000);
    check('the picture is fully back', slotOpacities().every(o => o === 255));

    console.log('smoke: removing it again');
    changed = monitorsChanged();
    second.destroy();
    await changed;
    check('the saver still shows after the monitor is removed', overlayShowing());
    const back = moduleLayers();
    console.log(`smoke: layers on each monitor: ${JSON.stringify(back)}`);
    check('Aurora and Clock on the one monitor left', back.length === 1 && bothLayers(back));
    await Scripting.sleep(1000);

    console.log('smoke: simulating activity');
    await resetIdletime();
    await waitFor('the saver to close after activity', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: disabling while the saver shows');
    await waitFor('the saver to show again', overlayShowing, SHOW_TIMEOUT);
    Main.extensionManager.disableExtension(UUID);
    await waitFor('the saver to be gone after disable', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: enabling again');
    Main.extensionManager.enableExtension(UUID);
    await waitFor('the saver to show after enable', overlayShowing, SHOW_TIMEOUT);
    Main.extensionManager.disableExtension(UUID);
    await waitFor('the saver to be gone at the end', () => !overlayShowing(), CLOSE_TIMEOUT);

    console.log('smoke: passed');
}
