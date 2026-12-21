// SPDX-License-Identifier: GPL-3.0-or-later
//
// The controller: waits for idle, shows the overlay with the scene in it (a background
// and a face on every monitor), closes it on any input.
//
// For now it runs until input, on purpose, for testing. The hand-over to GNOME's own
// blanking and lock (after a set run time) is planned for 0.5.0; see ROADMAP.md.

import {IdleWatcher} from './idle.js';
import {Inhibitor} from './inhibitor.js';
import {lineUp} from './lineup.js';
import {Overlay} from './overlay.js';
import {createHost} from './host.js';
import {readMotion} from './motion.js';
import {Registry} from './registry.js';
import {Scene} from './scene.js';
import {Timebase} from './timebase.js';
import {MODULES, LAYERS, MODE} from '../modules/index.js';

export class Saver {
    /** @param {Gio.Settings} settings - the extension's settings */
    constructor(settings) {
        this._settings = settings;
        this._host = createHost();
        this._registry = new Registry();
        for (const module of MODULES)
            this._registry.register(module);

        this._turn = 0; // how many times the saver has shown; the backgrounds alternate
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
        const scene = new Scene({
            registry: this._registry,
            host: this._host,
            timebase: new Timebase({
                now: () => this._host.now(),
                seed: Math.floor(Math.random() * 2 ** 32),
            }),
            motion: readMotion(),
            layers: lineUp({
                layers: LAYERS, registry: this._registry, has: this._host.has(), turn: this._turn++,
            }),
            mode: MODE,
            onError: (id, e) => console.error(`Electric Dreams: "${id}" failed to start: ${e}`),
        });
        // The scene stops its modules before the overlay destroys the actors they draw in.
        this._overlay = new Overlay({
            beforeLayout: () => scene.clearSurfaces(),
            onSurfaces: surfaces => scene.setSurfaces(surfaces),
            onDestroy: () => scene.destroy(),
        });
        scene.start();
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
        this._registry = null;
        this._host = null;
    }
}
