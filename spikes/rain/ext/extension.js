// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: the runner for your own session, to measure the Rain on your real monitors.
// install.sh packs it with ../bench.js and installs it as its own extension; uninstall.sh
// removes it. Never shipped. It measures the Rain of the Electric Dreams installed beside
// it (tools/install-dev.sh), which needn't be enabled.
//
// Enabling it starts a run 5 seconds later. The Rain and the Clock cover every monitor for
// about a minute and a half, measured over bench.js's windows of time. Any key or click
// stops it early. It logs "spike: ..." lines to Shell's log. Everything is made after
// enable() and taken down by the end of the run or disable().

import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Bench, WINDOWS, loadExtension} from './bench.js';

const DELAY = 5;      // seconds before the run starts
const say = text => console.log(`spike: ${text}`);

export default class RainSpikeExtension extends Extension {
    enable() {
        this._sources = new Set();
        this._bench = null;
        say(`starting in ${DELAY} s, for about ${WINDOWS[WINDOWS.length - 1].to} s; any key or click stops it`);
        loadExtension().then(extension => {
            if (this._sources)   // not disabled meanwhile
                this._after(DELAY, () => this._start(extension));
        }).catch(e => say(`can't start: ${e.message}`));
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

    _start(extension) {
        this._bench = new Bench({
            extension, say, modal: true,
            // Taken down from a timeout, not inside the actor's own event handler.
            onInput: () => this._after(0, () => this._finish('stopped by a key or click')),
        });
        this._bench.start();
        for (const {name, from, to} of WINDOWS) {
            this._after(from, () => this._bench.resetCounters());
            this._after(to, () => this._bench.report(`${name}, ${from} to ${to} s`));
        }
        this._after(WINDOWS[WINDOWS.length - 1].to + 1, () => this._finish('done'));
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
