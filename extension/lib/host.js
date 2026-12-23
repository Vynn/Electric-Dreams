// SPDX-License-Identifier: GPL-3.0-or-later
//
// What the core (context, track, scene) needs from GNOME Shell, in one place, so the
// core itself has no Shell imports and the unit tests can pass a fake
// (tests/unit/fake-host.js) with the same shape.
//
// Checked in the sources (see "APIs checked" in docs/development.md):
// - GLib 2.88 (GNOME 50) and 2.90 (51): g_timeout_add_full, g_source_remove,
//   g_get_monotonic_time.
// - Mutter 50.0 and 51.0 (src/meta/compositor.h, src/meta/meta-later.h,
//   src/compositor/meta-later.c): meta_compositor_get_laters, meta_laters_add and
//   meta_laters_remove. A BEFORE_REDRAW later makes the stage update every monitor once
//   (clutter_stage_schedule_update) and runs at the start of that update, from the
//   stage's before-update signal; returning false removes it. Shell's global.compositor
//   (src/shell-global.c, 50.0 and 51.0).
// - Mutter 50.0 and 51.0 (clutter/clutter/clutter-stage.c, clutter-stage-view.h): the
//   stage's after-update signal (view, frame), emitted as each monitor's update ends,
//   and clutter_stage_view_get_refresh_rate. When a frame reached the screen can't be
//   read from GJS in 50: the presented signal's frame info is a plain pointer, which GJS
//   refuses, and ClutterFrame's expected presentation time has no out annotation.
// - GNOME Shell 50.0 and 51.0 (js/ui/environment.js, js/misc/animationUtils.js):
//   actor.ease() makes every duration 0 when animations are turned off, unless it is
//   given animationRequired: true. The saver always passes it, and slows down instead.
// - Mutter 50.0 and 51.0: meta_backend_is_rendering_hardware_accelerated
//   (src/meta/meta-backend.h), which js/ui/main.js calls the same way.
// - gnome-settings-daemon 50.0 and 51.0 (plugins/color/gsd-color-manager.c): Sunrise and
//   Sunset, in hours from midnight, or -1 until Night Light's service has worked them out.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

const SUN_SERVICE = 'org.gnome.SettingsDaemon.Color';
const SUN_PATH = '/org/gnome/SettingsDaemon/Color';

/** @returns {object} the host, made by the Saver in enable() */
export function createHost() {
    return {
        /** @returns {number} seconds, monotonic */
        now() {
            return GLib.get_monotonic_time() / 1e6;
        },

        /** @returns {object} what this computer has, by module need (registry.js) */
        has() {
            return {hardware: global.backend.is_rendering_hardware_accelerated()};
        },

        // Asks for today's sunrise and sunset, without waiting: fn(sunrise, sunset) comes
        // later, or never if the service isn't there. Returns a function that cancels it.
        askSun(fn) {
            const cancellable = new Gio.Cancellable();
            Gio.DBus.session.call(SUN_SERVICE, SUN_PATH, 'org.freedesktop.DBus.Properties', 'GetAll',
                new GLib.Variant('(s)', [SUN_SERVICE]), new GLib.VariantType('(a{sv})'),
                Gio.DBusCallFlags.NO_AUTO_START, -1, cancellable, (bus, result) => {
                    let known;
                    try {
                        [known] = bus.call_finish(result).recursiveUnpack();
                    } catch {
                        return; // cancelled, or no such service: the usual times stay
                    }
                    fn(known.Sunrise, known.Sunset);
                });
            return () => cancellable.cancel();
        },

        // A GLib timeout. A one-shot source removes itself after running.
        timeout(ms, fn, repeat) {
            return GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                try {
                    fn();
                } catch (e) {
                    console.error(`Electric Dreams: a timer failed: ${e}`);
                }
                return repeat ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
            });
        },

        clearTimeout(id) {
            GLib.source_remove(id);
        },

        // A plain actor filling its parent, for a slot or a module's layer.
        createLayer(parent, {name, width, height, opacity}) {
            const layer = new St.Widget({name, x: 0, y: 0, width, height, opacity});
            parent.add_child(layer);
            return layer;
        },

        destroyLayer(layer) {
            layer.destroy();
        },

        fade(actor, opacity, ms) {
            actor.ease({
                opacity,
                duration: ms,
                mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                animationRequired: true,
            });
        },

        ease(actor, params) {
            actor.ease({...params, animationRequired: true});
        },

        // Runs fn once at the start of the next frame Shell draws, and makes Shell draw
        // one (context/beat.js). Returns a function that cancels it.
        beforeFrame(fn) {
            return beforeRedraw(fn);
        },

        // Asks Shell for one update with nothing new to draw (context/beat.js). Returns a
        // function that cancels it.
        requestUpdate() {
            return beforeRedraw(() => {});
        },

        // Calls fn({key, at, interval}) each time an update of a monitor ends: which
        // monitor (its stage view, only compared), when (seconds, monotonic, as now()),
        // and its refresh interval in seconds. Returns a function that stops it.
        watchUpdates(fn) {
            const id = global.stage.connect('after-update', (_stage, view) => {
                try {
                    fn({key: view, at: GLib.get_monotonic_time() / 1e6, interval: 1 / view.get_refresh_rate()});
                } catch (e) {
                    console.error(`Electric Dreams: an update watcher failed: ${e}`);
                }
            });
            return () => global.stage.disconnect(id);
        },
    };
}

// A Mutter later that runs fn at the start of the next update, which it makes Shell do.
// Returns a function that cancels it; nothing once it has run.
function beforeRedraw(fn) {
    const laters = global.compositor.get_laters();
    let id = laters.add(Meta.LaterType.BEFORE_REDRAW, () => {
        id = 0;
        try {
            fn();
        } catch (e) {
            console.error(`Electric Dreams: a frame callback failed: ${e}`);
        }
        return GLib.SOURCE_REMOVE;
    });
    return () => {
        if (id)
            laters.remove(id);
        id = 0;
    };
}
