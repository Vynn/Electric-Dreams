// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway spike for plan decisions 11 and 12: the runner for your own session, to
// measure the Rain on your real monitors. install.sh packs it with ../bench.js,
// extension/lib/compat.js and the drop shapes (as bench.js, lib/compat.js and shapes/
// beside this file) and installs it as its own extension; uninstall.sh removes it.
// Never shipped.
//
// Enabling it starts a run 5 seconds later. The rain covers every monitor for two
// stages of 25 seconds (5 to settle, 20 measured): steady rain with drops running
// sometimes, then heavy rain with drops running often. Any key or click stops it early.
// It logs "spike: ..." lines to Shell's log. Everything is made after enable() and taken
// down by the end of the run or disable().

import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Bench} from './bench.js';
import {createShaderEffect} from './lib/compat.js';

const DELAY = 5;      // seconds before the run starts
const SETTLE = 5;     // seconds after a stage change before measuring
const MEASURE = 20;   // seconds measured a stage
const STAGES = [
    {label: 'steady rain, drops run sometimes', rain: 12, runMass: 40},
    {label: 'heavy rain, drops run often', rain: 24, runMass: 28},
];
const say = text => console.log(`spike: ${text}`);

export default class RainSpikeExtension extends Extension {
    enable() {
        this._sources = new Set();
        this._bench = null;
        say(`starting in ${DELAY} s, for about ${STAGES.length * (SETTLE + MEASURE)} s; any key or click stops it`);
        this._after(DELAY, () => this._start());
    }

    disable() {
        this._finish('disabled');
        this._sources = null;
    }

    // A one-off GLib timeout, removed by _finish() if it hasn't run yet. If the callback
    // throws, the run is taken down at once, so an error can't leave the screen covered
    // and the keyboard and pointer taken.
    _after(seconds, callback) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, seconds * 1000, () => {
            this._sources.delete(id);
            try {
                callback();
            } catch (e) {
                console.error(e);
                this._finish(`failed: ${e.message}`);
            }
            return GLib.SOURCE_REMOVE;
        });
        this._sources.add(id);
    }

    _start() {
        this._bench = new Bench({
            createShaderEffect, say, shapesDir: GLib.build_filenamev([this.path, 'shapes']), modal: true,
            // Taken down from a timeout, not inside the actor's own event handler.
            onInput: () => this._after(0, () => this._finish('stopped by a key or click')),
        });
        this._bench.start();
        this._stage(0);
    }

    _stage(i) {
        if (i >= STAGES.length) {
            this._finish('done');
            return;
        }
        const stage = STAGES[i];
        this._bench.setStage(stage);
        this._after(SETTLE, () => {
            this._bench.resetCounters();
            this._after(MEASURE, () => {
                this._bench.report(stage.label);
                this._stage(i + 1);
            });
        });
    }

    _finish(why) {
        for (const id of this._sources ?? [])
            GLib.Source.remove(id);
        this._sources?.clear();
        if (!this._bench)
            return;
        const bench = this._bench;
        this._bench = null;   // first, so a failing stop() isn't tried twice
        bench.stop();
        say(why);
    }
}
