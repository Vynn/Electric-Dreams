// SPDX-License-Identifier: GPL-3.0-or-later
//
// Electric Dreams: entry point. Everything the extension makes is owned by the Saver,
// so disable() only has to destroy that one object. Both methods stay synchronous:
// GNOME Shell 51 throws if disable() is async.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Saver} from './lib/saver.js';

export default class ElectricDreamsExtension extends Extension {
    enable() {
        this._saver = new Saver(this.getSettings());
    }

    disable() {
        this._saver?.destroy();
        this._saver = null;
    }
}
