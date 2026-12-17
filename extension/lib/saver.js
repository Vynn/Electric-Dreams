// SPDX-License-Identifier: GPL-3.0-or-later
//
// The controller: waits for idle, shows the overlay, closes it on any input.
//
// Milestone 1 runs until input, on purpose, for testing. The hand-over to GNOME's own
// blanking and lock (after a set run time) comes in a later milestone; see ROADMAP.md.

import {IdleWatcher} from './idle.js';
import {Inhibitor} from './inhibitor.js';
import {Overlay} from './overlay.js';

export class Saver {
    /** @param {Gio.Settings} settings - the extension's settings */
    constructor(settings) {
        this._settings = settings;
        this._overlay = null;
        this._closing = new Set(); // overlays still fading out
        this._inhibitor = new Inhibitor();

        this._idle = new IdleWatcher({
            delaySeconds: settings.get_uint('idle-delay'),
            onIdle: () => this._show(),
            onActive: () => this._hide(),
        });
        this._settingsId = settings.connect('changed::idle-delay',
            () => this._idle.setDelay(settings.get_uint('idle-delay')));
    }

    _show() {
        if (this._overlay)
            return;
        this._overlay = new Overlay();
        this._inhibitor.hold();
        this._idle.watchForActivity();
    }

    _hide() {
        if (!this._overlay)
            return;
        this._inhibitor.release();

        const overlay = this._overlay;
        this._overlay = null;
        this._closing.add(overlay);
        overlay.close(() => this._closing.delete(overlay));
    }

    destroy() {
        this._settings.disconnect(this._settingsId);
        this._settings = null;
        this._idle.destroy();
        this._inhibitor.destroy();

        this._overlay?.destroy();
        this._overlay = null;
        for (const overlay of this._closing)
            overlay.destroy();
        this._closing.clear();
    }
}
