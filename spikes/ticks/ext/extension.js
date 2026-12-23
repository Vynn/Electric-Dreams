// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: the runner for your own session. install.sh packs it with ../phases.js and
// installs it as its own extension; uninstall.sh removes it. Never shipped. It uses the
// Electric Dreams installed beside it (tools/install-dev.sh), which stays enabled.
//
// Enabling it starts a run 5 seconds later: the phases in phases.js, about four and a half
// minutes in all. The first phase leaves your desktop uncovered; after that every monitor
// is covered, and any key or click stops it early. It logs "tick-spike: ..." lines to
// Shell's log. Everything is made after enable() and taken down by the end of the run or
// by disable().

import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Run, loadLib} from './phases.js';

const DELAY = 5; // seconds before the run starts
const say = text => console.log(`tick-spike: ${text}`);

export default class TickSpikeExtension extends Extension {
    enable() {
        this._enabled = true;
        this._timer = 0;
        this._run = null;
        say(`starting in ${DELAY} s; keep your hands off the keyboard and mouse until it says "done"`);
        loadLib().then(lib => {
            if (!this._enabled)
                return;
            this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, DELAY, () => {
                this._timer = 0;
                this._run = new Run({lib, say, onDone: () => (this._run = null)});
                this._run.start();
                return GLib.SOURCE_REMOVE;
            });
        }).catch(e => say(`can't start: ${e.message}`));
    }

    disable() {
        this._enabled = false;
        if (this._timer)
            GLib.Source.remove(this._timer);
        this._timer = 0;
        this._run?.stop('disabled');
        this._run = null;
    }
}
