// SPDX-License-Identifier: GPL-3.0-or-later
//
// Throwaway: the runner for your own session. install.sh packs it with ../sidebyside.js
// and installs it as its own extension; uninstall.sh removes it. Never shipped. It uses
// the Electric Dreams installed beside it (tools/install-dev.sh), which stays enabled.
//
// Enabling it covers every monitor with the Rain 3 seconds later, its drops drawn today's
// way on one monitor and as a mesh on the other, until Esc (keys: sidebyside.js). To see
// it again, disable and enable it. It logs "drops-ab: ..." lines to Shell's log.
// Everything is made after enable() and taken down by Esc or by disable().

import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Run, loadLib} from './sidebyside.js';

const DELAY = 3; // seconds before it shows
const say = text => console.log(`drops-ab: ${text}`);

export default class DropsSpikeExtension extends Extension {
    enable() {
        this._enabled = true;
        this._timer = 0;
        this._run = null;
        say(`showing in ${DELAY} s`);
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
