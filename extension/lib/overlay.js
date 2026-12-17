// SPDX-License-Identifier: GPL-3.0-or-later
//
// The saver's surface: one root actor covering the whole stage, with one painted child
// per monitor, above all windows and popups, holding a modal grab.
//
// Checked in GNOME Shell's source at 50.0 and 51.0:
// - Main.layoutManager.addTopChrome() adds the actor to uiGroup "above all windows,
//   including popups", and untracks it automatically when it's destroyed.
// - Main.pushModal() returns a Clutter.Grab and never reports failure (Clutter has no
//   grab-state query in 50 or 51); a later grab can only revoke ours. Dismissal doesn't
//   depend on the grab: it comes from the idle monitor (idle.js). The grab is there so
//   that input doesn't reach the windows underneath while the saver shows.
// - Main.layoutManager.monitors and its 'monitors-changed' signal.

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Found by this name in tests/shell/smoke.js.
export const OVERLAY_NAME = 'electric-dreams-overlay';

const FADE_MS = 400;

export class Overlay {
    constructor() {
        this._root = new St.Widget({name: OVERLAY_NAME, reactive: true, opacity: 0});
        Main.layoutManager.addTopChrome(this._root);
        this._layout();
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._layout());
        this._grab = Main.pushModal(this._root);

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
        this._root.destroy_all_children();
        this._root.set_position(0, 0);
        this._root.set_size(global.stage.width, global.stage.height);
        for (const monitor of Main.layoutManager.monitors) {
            this._root.add_child(new St.Widget({
                style_class: 'electric-dreams-monitor',
                x: monitor.x,
                y: monitor.y,
                width: monitor.width,
                height: monitor.height,
            }));
        }
    }

    // Gives input back at once, then fades out and destroys itself.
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
            const root = this._root;
            this._root = null;
            root.destroy();
        }
    }

    _release() {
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
