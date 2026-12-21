// SPDX-License-Identifier: GPL-3.0-or-later
//
// What the core (context, track, scene) needs from GNOME Shell, in one place, so the
// core itself has no Shell imports and the unit tests can pass a fake
// (tests/unit/fake-host.js) with the same shape.
//
// Checked in the sources (see "APIs checked" in docs/development.md):
// - GLib 2.88 (GNOME 50) and 2.90 (51): g_timeout_add_full, g_source_remove,
//   g_get_monotonic_time.
// - Mutter 50.0 and 51.0: ClutterTimeline's actor, duration and repeat-count
//   properties and new-frame signal. With an actor, a timeline runs on that actor's
//   frame clock, so frame callbacks follow its monitor. ClutterActor's destroy signal
//   runs its handlers before the class handler that destroys the children
//   (G_SIGNAL_RUN_CLEANUP, clutter_actor_real_destroy).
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

        // Calls fn on every frame of the monitor the actor is on. Returns a stop function.
        // It also stops by itself when the actor is destroyed first. When Shell exits with
        // the saver showing, the actors go while the modules are still running, and the
        // timeline went on calling fn on actors that were gone (seen in a nested session,
        // 2026-12-19). The actor's destroy handlers run before its children are destroyed.
        frames(actor, fn) {
            const timeline = new Clutter.Timeline({actor, duration: 1000, repeat_count: -1});
            const frameId = timeline.connect('new-frame', () => fn());
            let stopped = false;
            const stop = () => {
                if (stopped)
                    return;
                stopped = true;
                timeline.disconnect(frameId);
                timeline.stop();
            };
            const destroyId = actor.connect('destroy', stop);
            timeline.start();
            return () => {
                if (!stopped)
                    actor.disconnect(destroyId); // still alive: leave nothing on it
                stop();
            };
        },
    };
}
