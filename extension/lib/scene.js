// SPDX-License-Identifier: GPL-3.0-or-later
//
// The picture on every monitor: tracks stacked bottom to top (a background, then a
// face), each in its own slot on each monitor, sharing one theme. Rotating backgrounds
// later is a longer list and a cycle time for the background track; a new layer is one
// more entry in `layers`. Plain JavaScript with no Shell imports.
//
// Display modes (decision 8): 'span', the default from milestone 4, makes one picture
// across all monitors. Each monitor still has its own copy of each module, and each copy
// draws its part of a shared canvas (the "slices" option), with the canvas, the largest
// area the monitors fully cover and the primary monitor given to it here. A module that
// can't span is shown per monitor. 'per-monitor' gives every monitor its own picture.

import {Theme} from './theme.js';
import {Track} from './track.js';
import {canvasFor, placeIn, largestCovered} from './timebase.js';

// After a monitor is added or removed, the picture re-forms and fades back in.
const REFORM_FADE_MS = 1200;

export class Scene {
    /**
     * @param {object} params
     * @param {object} params.registry - the modules
     * @param {object} params.host - what the core needs from Shell (host.js)
     * @param {object} params.timebase - shared start time and seed
     * @param {object} params.motion - {reduced, speed}
     * @param {object[]} params.layers - bottom first: {kind, ids, cycleSeconds}
     * @param {string} [params.mode] - 'span' (the default) or 'per-monitor'
     * @param {Function} [params.onError] - onError(id, error) when a module fails
     */
    constructor({registry, host, timebase, motion, layers, mode = 'span', onError}) {
        this._host = host;
        this._layers = layers;
        this._fadeMs = REFORM_FADE_MS * (motion?.reduced ? 2 : 1);
        this.theme = new Theme();
        this._tracks = layers.map(layer => new Track({
            registry,
            host,
            timebase,
            theme: this.theme,
            motion,
            mode,
            kind: layer.kind,
            ids: layer.ids,
            cycleSeconds: layer.cycleSeconds,
            onError,
        }));
        this._slots = [];
        this._laidOut = false; // the first layout comes in with the overlay's own fade
    }

    get tracks() {
        return [...this._tracks];
    }

    /**
     * Gives the scene its monitors: at the start, and again after a hot-plug, when the
     * picture re-forms on the new layout and fades back in.
     *
     * @param {object[]} monitors - each {actor, x, y, width, height, monitor, primary}
     */
    setSurfaces(monitors) {
        this.clearSurfaces();
        const reform = this._laidOut;
        this._laidOut = true;

        // The canvas, and where a spanning face can go: in canvas coordinates, the same
        // for every monitor.
        const canvas = canvasFor(monitors);
        const toCanvas = r => ({x: r.x - canvas.x, y: r.y - canvas.y, width: r.width, height: r.height});
        const primary = monitors.find(m => m.primary) ?? monitors[0];
        const area = toCanvas(largestCovered(monitors, primary));
        const primaryRect = primary ? toCanvas(primary) : area;

        const perTrack = this._tracks.map(() => []);
        for (const m of monitors) {
            this._tracks.forEach((_track, i) => {
                // Made in stacking order: the first track's slot ends up at the bottom.
                const slot = this._host.createLayer(m.actor, {
                    name: `electric-dreams-${this._layers[i].kind}`,
                    width: m.width,
                    height: m.height,
                    opacity: reform ? 0 : 255,
                });
                this._slots.push(slot);
                perTrack[i].push({
                    actor: slot,
                    width: m.width,
                    height: m.height,
                    monitor: m.monitor,
                    canvas: placeIn(canvas, m),
                    area,
                    primary: primaryRect,
                });
            });
        }
        this._tracks.forEach((track, i) => track.setSurfaces(perTrack[i]));
        if (reform) {
            for (const slot of this._slots)
                this._host.fade(slot, 255, this._fadeMs);
        }
    }

    /** Stops every module and removes the slots, before the monitors go away. */
    clearSurfaces() {
        for (const track of this._tracks)
            track.clearSurfaces();
        for (const slot of this._slots)
            this._host.destroyLayer(slot);
        this._slots = [];
    }

    /** Shows the first module of each track, bottom first. */
    start() {
        for (const track of this._tracks)
            track.start();
    }

    destroy() {
        for (const track of this._tracks)
            track.destroy();
        for (const slot of this._slots)
            this._host.destroyLayer(slot);
        this._slots = [];
    }
}
