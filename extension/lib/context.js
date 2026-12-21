// SPDX-License-Identifier: GPL-3.0-or-later
//
// A module's context: one per module per monitor. Everything a module schedules or
// connects goes through it, so stopping the module removes all of it. That is what lets
// disable() leave nothing behind, which extensions.gnome.org review requires.
//
// The core here only keeps a list of things to release. The methods modules call come
// from helpers in context/, one file each; a helper adds its methods to ctx and gives
// the core a release function for each thing it makes. A new helper (shaders, say) is a
// new file in that list; nothing here changes. Plain JavaScript with no Shell imports:
// whatever needs Shell comes in through the host (see host.js, and the fake one in
// tests/unit/).

import * as timers from './context/timers.js';
import * as signals from './context/signals.js';
import * as time from './context/time.js';
import * as theme from './context/theme.js';
import * as ease from './context/ease.js';
import * as frame from './context/frame.js';
import * as sun from './context/sun.js';

const HELPERS = [timers, signals, time, theme, ease, frame, sun];

/**
 * @param {object} options
 * @param {object} options.host - what the core needs from Shell (host.js)
 * @param {object} options.timebase - shared start time and seed (timebase.js)
 * @param {object} options.theme - values shared between layers (theme.js)
 * @param {object} options.motion - {reduced, speed} (motion.js)
 * @param {string} options.moduleId - the module this context is for
 * @param {object} options.surface - the module's surface on this monitor
 * @returns {object} {ctx, dispose, live}: ctx for the module, dispose() to remove
 *   everything, live() to count what is still held (0 after dispose, for tests)
 */
export function createContext(options) {
    const held = new Set();
    let alive = true;

    const kit = {
        ...options,
        get alive() {
            return alive;
        },
        // Keeps a release function until dispose(), or until release() or forget().
        hold(release) {
            const handle = {release};
            held.add(handle);
            return handle;
        },
        // Releases one thing now.
        release(handle) {
            if (handle && held.delete(handle))
                handle.release();
        },
        // Drops one thing that has already gone by itself (a timer that has fired).
        forget(handle) {
            held.delete(handle);
        },
    };

    const ctx = {
        get alive() {
            return alive;
        },
        moduleId: options.moduleId,
        /** @param {Function} fn - called once when the module stops */
        onStop(fn) {
            if (alive)
                kit.hold(fn);
        },
    };
    for (const helper of HELPERS)
        helper.install(ctx, kit);

    function dispose() {
        if (!alive)
            return;
        alive = false;
        // Newest first, so things made later (which may depend on earlier ones) go first.
        for (const handle of [...held].reverse()) {
            try {
                handle.release();
            } catch (e) {
                console.error(`Electric Dreams: cleanup failed in "${options.moduleId}": ${e}`);
            }
        }
        held.clear();
    }

    return {ctx, dispose, live: () => held.size};
}
