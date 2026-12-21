// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: measures the extension's own Rain on real monitors (plan decision 12). Not
// shipped and not part of the tests. The shared part of the two runners: spike.js (a
// nested Shell, run.sh) and ext/extension.js (your own session, install.sh).
//
// It shows the Rain and the Clock on every monitor with Electric Dreams' own scene and
// modules, loaded from the installed extension, so what it measures is what ships. The
// saver itself isn't involved. Until 2026-12-21 it ran a copy of the design study; those
// results are in docs/research/gnome-shell-extension.md.
//
// The cost: frames Shell drew a second on each monitor and the longest gap between them
// (the stage's after-paint signal; the view's layout and refresh rate), the primary
// monitor's frame clock (timeline ticks a second), and the JavaScript time the modules
// take a second. Taking it all down leaves nothing behind, naming anything new it finds.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'electric-dreams@vynn.github.io';

// Measured one after the other, in seconds from the start: the glass starts dry, and it
// takes a minute or so until as many trails fade as are made.
export const WINDOWS = [
    {name: 'filling', from: 0, to: 10},
    {name: 'running', from: 10, to: 50},
    {name: 'steady', from: 60, to: 90},
];

/** @returns {Promise<object>} what the bench needs from the installed extension */
export async function loadExtension() {
    const extension = Main.extensionManager.lookup(UUID);
    if (!extension)
        throw new Error(`${UUID} isn't installed`);
    const load = path => import(`${extension.dir.get_uri()}/${path}`);
    return {
        ...await load('lib/registry.js'), ...await load('lib/scene.js'), ...await load('lib/timebase.js'),
        ...await load('lib/host.js'), ...await load('modules/index.js'),
    };
}

// start() covers every monitor; after resetCounters() and a wait, report() logs what it
// measured; stop() takes it all down. With modal, it takes the keyboard and pointer
// (Main.pushModal, Shell 50.0 and 51.0) and calls onInput on any key or click.
export class Bench {
    constructor({extension, say, modal = false, onInput = null}) {
        this._extension = extension;
        this._say = say;
        this._modal = modal;
        this._onInput = onInput;
    }

    start() {
        const {Registry, Scene, Timebase, createHost, MODULES, MODE} = this._extension;
        const layout = Main.layoutManager;
        const monitors = layout.monitors;
        const x0 = Math.min(...monitors.map(m => m.x)), y0 = Math.min(...monitors.map(m => m.y));
        this._say(`hardware accelerated: ${global.backend.is_rendering_hardware_accelerated()}`);
        this._say(`monitors: ${monitors.map(m => `${m.width}x${m.height}+${m.x}+${m.y} (scale ${m.geometry_scale})`).join(', ')}`);

        this._uiGroup = layout.uiGroup;
        this._before = new Set(this._uiGroup.get_children());
        this._root = new St.Widget({
            name: 'rain-spike', reactive: true, x: x0, y: y0,
            width: Math.max(...monitors.map(m => m.x + m.width)) - x0,
            height: Math.max(...monitors.map(m => m.y + m.height)) - y0,
        });
        this._uiGroup.add_child(this._root);
        const surfaces = monitors.map((m, index) => {
            const actor = new St.Widget({
                name: `rain-spike-${index}`, x: m.x - x0, y: m.y - y0, width: m.width, height: m.height,
                clip_to_allocation: true, style: 'background-color: black;',
            });
            this._root.add_child(actor);
            return {
                actor, x: m.x, y: m.y, width: m.width, height: m.height, monitor: index,
                primary: index === layout.primaryIndex,
            };
        });

        // The extension's own host, with the modules' frame callbacks timed.
        this._jsMs = this._jsMost = 0;
        const host = createHost();
        const {frames} = host;
        host.frames = (actor, fn) => frames(actor, () => {
            const t0 = GLib.get_monotonic_time();
            fn();
            const ms = (GLib.get_monotonic_time() - t0) / 1000;
            this._jsMs += ms;
            this._jsMost = Math.max(this._jsMost, ms);
        });
        const registry = new Registry();
        MODULES.forEach(m => registry.register(m));
        const t0 = GLib.get_monotonic_time();
        this._scene = new Scene({
            registry, host, mode: MODE,
            timebase: new Timebase({now: () => host.now(), seed: Math.floor(Math.random() * 2 ** 32)}),
            motion: {reduced: false, speed: 1},
            layers: [
                {kind: 'background', ids: ['rain'], cycleSeconds: 0},
                {kind: 'face', ids: ['clock'], cycleSeconds: 0},
            ],
            onError: (id, e) => this._say(`"${id}" failed to start: ${e.message}`),
        });
        this._scene.setSurfaces(surfaces);
        this._scene.start();
        this._say(`the scene started in ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(0)} ms`);
        // Each monitor's water layer (water.js): the trails' actor, then the drops'.
        this._waters = surfaces.map(({actor}) => actor.get_first_child().get_first_child()?.get_first_child()).filter(Boolean);

        if (this._modal) {
            this._grab = Main.pushModal(this._root);
            const stop = () => {
                this._onInput?.();
                return Clutter.EVENT_STOP;
            };
            this._root.connect('key-press-event', stop);
            this._root.connect('button-press-event', stop);
        }

        // Frames each monitor drew: after-paint comes once a view.
        this._began = GLib.get_monotonic_time();
        this._views = new Map();
        this._paintId = global.stage.connect('after-paint', (_stage, view) => {
            const now = GLib.get_monotonic_time();
            let v = this._views.get(view);
            if (!v) {
                v = {count: 0, last: 0, gap: 0, long: 0};
                this._views.set(view, v);
            }
            if (v.last) {
                v.gap = Math.max(v.gap, now - v.last);
                if (now - v.last > 50000)
                    v.long++;
                // A long wait between frames is named with when it ended, to find its cause.
                if (now - v.last > 200000) {
                    this._say(`long gap: ${((now - v.last) / 1000).toFixed(0)} ms, ending ` +
                        `${((now - this._began) / 1e6).toFixed(1)} s after the start`);
                }
            }
            v.last = now;
            v.count++;
        });

        this._timeline = new Clutter.Timeline({actor: surfaces.find(s => s.primary)?.actor ?? surfaces[0].actor, duration: 1000, repeat_count: -1});
        this._frameId = this._timeline.connect('new-frame', () => this._ticks++);
        this._timeline.start();
        this.resetCounters();
    }

    resetCounters() {
        this._start = GLib.get_monotonic_time();
        this._ticks = 0;
        this._jsMs = this._jsMost = 0;
        this._views.clear();
    }

    report(label) {
        const seconds = (GLib.get_monotonic_time() - this._start) / 1e6;
        const counts = this._waters.map(water => {
            const [strokes, drops] = water.get_children();
            return `${drops.get_children().filter(a => a.visible).length} drops, ` +
                `${strokes.trails.count} trail pieces, ${strokes.smudges.count} smudges`;
        });
        this._say(`${label}: ${counts.join('; ')}; JS ${(this._jsMs / seconds / 30).toFixed(2)} ms a thirtieth of a second ` +
            `(most ${this._jsMost.toFixed(1)} at once), ${(this._ticks / seconds).toFixed(1)} ticks a second`);
        for (const [view, v] of this._views) {
            // get_layout() has no out annotation, so it fills a rectangle passed in.
            const r = new Mtk.Rectangle();
            view.get_layout(r);
            this._say(`  monitor at ${r.x},${r.y} (${r.width}x${r.height}, ${view.get_refresh_rate().toFixed(0)} Hz): ` +
                `${(v.count / seconds).toFixed(1)} frames drawn a second, longest gap ${(v.gap / 1000).toFixed(0)} ms, ${v.long} over 50 ms`);
        }
    }

    // Take it all down, then name anything new left in uiGroup (Shell's own or ours).
    // Each part is checked, so this also cleans up after a start() that failed midway.
    stop() {
        if (this._timeline) {
            this._timeline.disconnect(this._frameId);
            this._timeline.stop();
            this._timeline = null;
        }
        if (this._paintId) {
            global.stage.disconnect(this._paintId);
            this._paintId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        this._scene?.destroy();
        this._scene = null;
        this._root?.destroy();
        this._root = null;
        if (!this._uiGroup)
            return;
        const now = this._uiGroup.get_children();
        this._say(`cleanup: uiGroup had ${this._before.size} children, has ${now.length}`);
        const describe = a => [a.constructor.name, a.name, a.style_class].filter(Boolean).join(' ');
        for (const a of now.filter(c => !this._before.has(c)))
            this._say(`cleanup: new in uiGroup since the start: ${describe(a)}`);
        this._views?.clear();
        this._waters = [];
        this._uiGroup = null;
    }
}
