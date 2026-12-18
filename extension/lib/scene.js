// SPDX-License-Identifier: GPL-3.0-or-later
//
// The picture on every monitor: tracks stacked bottom to top (a background, then a
// face), each in its own slot on each monitor, sharing one theme. Rotating backgrounds
// later is a longer list and a cycle time for the background track; a new layer is one
// more entry in `layers`. Plain JavaScript with no Shell imports.

import {Theme} from './theme.js';
import {Track} from './track.js';
import {canvasFor, placeIn} from './timebase.js';

export class Scene {
    /**
     * @param {object} params
     * @param {object} params.registry - the modules
     * @param {object} params.host - what the core needs from Shell (host.js)
     * @param {object} params.timebase - shared start time and seed
     * @param {object} params.motion - {reduced, speed}
     * @param {object[]} params.layers - bottom first: {kind, ids, cycleSeconds}
     * @param {Function} [params.onError] - onError(id, error) when a module fails
     */
    constructor({registry, host, timebase, motion, layers, onError}) {
        this._host = host;
        this._layers = layers;
        this.theme = new Theme();
        this._tracks = layers.map(layer => new Track({
            registry,
            host,
            timebase,
            theme: this.theme,
            motion,
            kind: layer.kind,
            ids: layer.ids,
            cycleSeconds: layer.cycleSeconds,
            onError,
        }));
        this._slots = [];
    }

    get tracks() {
        return [...this._tracks];
    }

    /**
     * Gives the scene its monitors: at the start, and again after a hot-plug.
     *
     * @param {object[]} monitors - each {actor, x, y, width, height, monitor}
     */
    setSurfaces(monitors) {
        this.clearSurfaces();
        const canvas = canvasFor(monitors);
        const perTrack = this._tracks.map(() => []);
        for (const m of monitors) {
            this._tracks.forEach((_track, i) => {
                // Made in stacking order: the first track's slot ends up at the bottom.
                const slot = this._host.createLayer(m.actor, {
                    name: `electric-dreams-${this._layers[i].kind}`,
                    width: m.width,
                    height: m.height,
                    opacity: 255,
                });
                this._slots.push(slot);
                perTrack[i].push({
                    actor: slot,
                    width: m.width,
                    height: m.height,
                    monitor: m.monitor,
                    canvas: placeIn(canvas, m),
                });
            });
        }
        this._tracks.forEach((track, i) => track.setSurfaces(perTrack[i]));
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
