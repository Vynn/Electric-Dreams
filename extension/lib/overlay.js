// SPDX-License-Identifier: GPL-3.0-or-later
//
// The saver's surface: one root actor covering the whole stage, with one painted child
// per monitor, above all windows and popups, holding a modal grab, with the mouse
// pointer hidden.
//
// Checked in GNOME Shell's source at 50.0 and 51.0:
// - Main.layoutManager.addTopChrome() adds the actor to uiGroup "above all windows,
//   including popups", and untracks it automatically when it's destroyed.
// - Main.pushModal() returns a Clutter.Grab and never reports failure (Clutter has no
//   grab-state query in 50 or 51); a later grab can only revoke ours. Dismissal doesn't
//   depend on the grab: it comes from the idle monitor (idle.js). The grab is there so
//   that input doesn't reach the windows underneath while the saver shows.
// - Main.layoutManager.monitors and its 'monitors-changed' signal, and primaryIndex, the
//   index of the primary monitor (-1 with none), set before the signal is emitted.
// - Pointer hiding copies Shell's lock screen (js/ui/screenShield.js): the seat's
//   inhibit_unfocus() plus the cursor tracker's inhibit_cursor_visibility(), undone in
//   reverse order. Both are reference-counted (Mutter's meta-cursor-tracker.c, Clutter's
//   clutter-seat.c), so this can't undo a hide someone else holds, such as the
//   magnifier's.
//
// The overlay owns the actors; the Saver's scene draws in them. The overlay tells it
// when the monitors are about to go (beforeLayout), when there are new ones (onSurfaces),
// and when the whole overlay is about to be destroyed (onDestroy), so the scene can stop
// its modules while their actors still exist.

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Found by this name in tests/shell/smoke.js.
export const OVERLAY_NAME = 'electric-dreams-overlay';

const FADE_MS = 400;

export class Overlay {
    /**
     * @param {object} [hooks]
     * @param {Function} [hooks.beforeLayout] - the monitor actors are about to be destroyed
     * @param {Function} [hooks.onSurfaces] - onSurfaces(surfaces): one per monitor, each
     *   {actor, x, y, width, height, monitor, primary}
     * @param {Function} [hooks.onDestroy] - the overlay is about to be destroyed
     */
    constructor({beforeLayout, onSurfaces, onDestroy} = {}) {
        this._beforeLayout = beforeLayout;
        this._onSurfaces = onSurfaces;
        this._onDestroy = onDestroy;
        this._root = new St.Widget({name: OVERLAY_NAME, reactive: true, opacity: 0});
        Main.layoutManager.addTopChrome(this._root);
        this._layout();
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._layout());
        this._grab = Main.pushModal(this._root);
        this._hidePointer();

        this._root.ease({
            opacity: 255,
            duration: FADE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    // One child per monitor, in logical (layout) pixels. Each child is painted, because an
    // actor with nothing painted gets no allocation on secondary monitors (a known Shell
    // quirk in 46 to 50).
    _layout() {
        this._beforeLayout?.();
        this._root.destroy_all_children();
        this._root.set_position(0, 0);
        this._root.set_size(global.stage.width, global.stage.height);
        const surfaces = [];
        for (const monitor of Main.layoutManager.monitors) {
            const actor = new St.Widget({
                style_class: 'electric-dreams-monitor',
                x: monitor.x,
                y: monitor.y,
                width: monitor.width,
                height: monitor.height,
                clip_to_allocation: true, // modules draw inside their own monitor
            });
            this._root.add_child(actor);
            surfaces.push({
                actor,
                x: monitor.x,
                y: monitor.y,
                width: monitor.width,
                height: monitor.height,
                monitor: monitor.index,
                primary: monitor.index === Main.layoutManager.primaryIndex,
            });
        }
        // Reactive and empty, above every monitor's actor; it draws nothing. After a frame
        // where something moved, Clutter finds the reactive actor under the pointer, then
        // subtracts from its box the box of every actor above it (clutter-pick-stack.c,
        // calculate_clear_area, 50.0 to 51.0). With the root as the only reactive actor,
        // that was every drop of the Rain: a fifth of Shell's time (owner's session,
        // 2026-12-22). Nothing is above this one. Being a child of the root, it keeps
        // input inside the modal grab.
        this._root.add_child(new Clutter.Actor({
            reactive: true,
            width: global.stage.width,
            height: global.stage.height,
        }));
        this._onSurfaces?.(surfaces);
    }

    _hidePointer() {
        this._seat = global.stage.context.get_backend().get_default_seat();
        this._cursorTracker = global.backend.get_cursor_tracker();
        this._seat.inhibit_unfocus();
        this._cursorTracker.inhibit_cursor_visibility();
        this._pointerHidden = true;
    }

    _showPointer() {
        if (!this._pointerHidden)
            return;
        this._cursorTracker.uninhibit_cursor_visibility();
        this._seat.uninhibit_unfocus();
        this._pointerHidden = false;
        this._cursorTracker = null;
        this._seat = null;
    }

    // Gives input and the pointer back at once, then fades out and destroys itself.
    close(onClosed) {
        this._release();
        this._root.ease({
            opacity: 0,
            duration: FADE_MS,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onStopped: () => {
                this.destroy();
                onClosed?.();
            },
        });
    }

    // Immediate, no fade. Safe to call more than once, and during close().
    destroy() {
        this._release();
        if (this._root) {
            const onDestroy = this._onDestroy;
            this._onDestroy = null;
            this._beforeLayout = null;
            this._onSurfaces = null;
            onDestroy?.();
            const root = this._root;
            this._root = null;
            root.destroy();
        }
    }

    _release() {
        this._showPointer();
        if (this._monitorsId) {
            Main.layoutManager.disconnect(this._monitorsId);
            this._monitorsId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
    }
}
