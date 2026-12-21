// SPDX-License-Identifier: GPL-3.0-or-later
//
// One layer of the scene, a background or a face: shows one module on every monitor at
// once, cross-fades to the next, and moves through a list on a timer. A port of the
// browser prototype's player (prototype/src/core.js), with one copy of the module per
// monitor, each with its own context. Plain JavaScript with no Shell imports.
//
// A surface is one monitor's place to draw:
//   actor          where this track's layers go (a slot the scene made)
//   width, height  in logical pixels
//   monitor        the monitor's index
//   canvas         this monitor's place in the box around all monitors (timebase.js):
//                  x and y of the monitor in it, and the canvas's width and height
//   area           the largest rectangle the monitors fully cover, in canvas
//                  coordinates: where a spanning face can go
//   primary        the primary monitor's rectangle, in canvas coordinates
// A module's start() gets the same, with actor being its own layer, and also:
//   mode           'span' if the scene spans and the module can, else 'per-monitor'
//   shared         one object for all of this module's copies while it shows, so they
//                  can agree on values (the Clock's size); new after a hot-plug

import {createContext} from './context.js';

const FADE_MS = 1200;

export class Track {
    /**
     * @param {object} params
     * @param {object} params.registry - the modules (registry.js)
     * @param {object} params.host - what the core needs from Shell (host.js)
     * @param {object} params.timebase - shared start time and seed
     * @param {object} params.theme - values shared between layers
     * @param {object} params.motion - {reduced, speed}
     * @param {string} [params.mode] - the scene's display mode: 'span' or 'per-monitor'
     * @param {string} params.kind - 'background' or 'face'
     * @param {string[]} params.ids - modules to show, in order
     * @param {number} [params.cycleSeconds] - time on each module; 0 stays on the first
     * @param {number} [params.fadeMs] - cross-fade time; doubled with reduced motion
     * @param {Function} [params.onError] - onError(id, error) when a module fails to start
     */
    constructor(params) {
        this._registry = params.registry;
        this._host = params.host;
        this._shared = {
            host: params.host,
            timebase: params.timebase,
            theme: params.theme,
            motion: params.motion,
        };
        this._mode = params.mode ?? 'per-monitor';
        this._kind = params.kind;
        this._ids = (params.ids ?? []).filter(id => this._registry.get(id)?.kind === params.kind);
        this._fadeMs = (params.fadeMs ?? FADE_MS) * (params.motion?.reduced ? 2 : 1);
        this._onError = params.onError ?? (() => {});

        this._surfaces = [];
        this._current = null; // {id, instances}
        this._pendingId = null; // what to show again once there are surfaces
        this._leaving = new Set(); // {entry, timer}: fading out
        this._index = -1;
        this._timer = 0;
        this._cycleMs = 0;
        this.setCycle(params.cycleSeconds ?? 0);
    }

    get current() {
        return this._current?.id ?? null;
    }

    get ids() {
        return [...this._ids];
    }

    /**
     * Shows the first module straight away: the overlay does the fading in. If it fails to
     * start, the next in the list that does.
     */
    start() {
        this._ids.some(id => this.show(id, {fade: false}));
    }

    /**
     * @param {string} id - a module of this track's kind
     * @param {object} [options]
     * @param {boolean} [options.fade] - cross-fade from the one showing (default true)
     * @returns {boolean} false if the module failed to start; the previous one stays
     */
    show(id, {fade = true} = {}) {
        const mod = this._registry.get(id);
        if (!mod || mod.kind !== this._kind)
            throw new Error(`Track: no ${this._kind} module "${id}"`);
        const entry = this._startEntry(id, fade ? 0 : 255);
        if (!entry)
            return false;
        if (this._current)
            this._retire(this._current, fade);
        this._current = entry;
        this._index = this._ids.indexOf(id);
        if (fade) {
            for (const instance of entry.instances)
                this._host.fade(instance.layer, 255, this._fadeMs);
        }
        this._schedule();
        return true;
    }

    /** @returns {boolean} whether the next module in the list started */
    next() {
        if (!this._ids.length)
            return false;
        const i = this._index < 0 ? 0 : (this._index + 1) % this._ids.length;
        return this.show(this._ids[i]);
    }

    /** @param {number} seconds - time on each module; 0 turns cycling off */
    setCycle(seconds) {
        this._cycleMs = Math.max(0, Number(seconds) || 0) * 1000;
        this._schedule();
    }

    /**
     * New monitors (hot-plug): the module showing starts again on them, without a fade; if
     * it fails there, another in the list does.
     *
     * @param {object[]} surfaces - one per monitor
     */
    setSurfaces(surfaces) {
        const id = this._current?.id ?? this._pendingId;
        this.clearSurfaces();
        this._surfaces = surfaces;
        this._pendingId = null;
        if (id === null || id === undefined)
            return;
        this._current = this._startEntry(id, 255);
        if (!this._current)
            this._ids.some(other => other !== id && this.show(other, {fade: false}));
    }

    /** Stops every copy, ready for new surfaces; remembers which module was showing. */
    clearSurfaces() {
        for (const leaving of [...this._leaving])
            this._finish(leaving);
        if (this._current) {
            this._pendingId = this._current.id;
            this._stopEntry(this._current);
            this._current = null;
        }
        this._surfaces = [];
    }

    destroy() {
        this._clearTimer();
        this.clearSurfaces();
        this._pendingId = null;
        this._index = -1;
    }

    _startEntry(id, opacity) {
        const mod = this._registry.get(id);
        const entry = {id, instances: []};
        const mode = mod.modes.includes(this._mode) ? this._mode : 'per-monitor';
        const shared = {};
        for (const surface of this._surfaces) {
            const layer = this._host.createLayer(surface.actor, {
                name: `electric-dreams-${id}`,
                width: surface.width,
                height: surface.height,
                opacity,
            });
            const own = {...surface, actor: layer, mode, shared};
            const made = createContext({...this._shared, moduleId: id, surface: own});
            entry.instances.push({mod, layer, surface: own, ...made});
            try {
                mod.start(made.ctx, own);
            } catch (e) {
                this._stopEntry(entry);
                this._onError(id, e);
                return null;
            }
        }
        return entry;
    }

    _stopEntry(entry) {
        for (const instance of entry.instances) {
            try {
                instance.mod.stop?.(instance.ctx, instance.surface);
            } catch (e) {
                console.error(`Electric Dreams: "${entry.id}" failed to stop: ${e}`);
            }
            instance.dispose();
            this._host.destroyLayer(instance.layer);
        }
        entry.instances = [];
    }

    _retire(entry, fade) {
        if (!fade) {
            this._stopEntry(entry);
            return;
        }
        for (const instance of entry.instances)
            this._host.fade(instance.layer, 0, this._fadeMs);
        const leaving = {entry, timer: 0};
        leaving.timer = this._host.timeout(this._fadeMs, () => {
            leaving.timer = 0; // fired: the source is gone
            this._finish(leaving);
        }, false);
        this._leaving.add(leaving);
    }

    _finish(leaving) {
        if (leaving.timer)
            this._host.clearTimeout(leaving.timer);
        leaving.timer = 0;
        this._leaving.delete(leaving);
        this._stopEntry(leaving.entry);
    }

    _schedule() {
        this._clearTimer();
        if (!this._cycleMs || this._ids.length < 2 || !this._current)
            return;
        this._timer = this._host.timeout(this._cycleMs, () => {
            this._timer = 0;
            this.next();
        }, false);
    }

    _clearTimer() {
        if (this._timer)
            this._host.clearTimeout(this._timer);
        this._timer = 0;
    }
}
