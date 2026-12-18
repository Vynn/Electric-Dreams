// SPDX-License-Identifier: GPL-3.0-or-later
//
// Values one layer of the scene shares with the others while the saver shows, such as
// the background's current accent colour, which the clock takes its tint from. Plain
// JavaScript with no Shell imports.
//
// Known keys:
//   accent   [r, g, b], 0 to 1: a colour from the background's current palette

export class Theme {
    constructor() {
        this._values = {};
        this._watchers = new Set();
    }

    get(key) {
        return this._values[key];
    }

    /**
     * Merges values in and tells every watcher.
     *
     * @param {object} values - keys and their new values
     */
    set(values) {
        Object.assign(this._values, values);
        for (const watcher of [...this._watchers]) {
            try {
                watcher(this._values);
            } catch (e) {
                console.error(`Electric Dreams: a theme watcher failed: ${e}`);
            }
        }
    }

    /**
     * @param {Function} fn - called with all values after each set()
     * @returns {Function} stops watching
     */
    watch(fn) {
        this._watchers.add(fn);
        return () => this._watchers.delete(fn);
    }

    get watcherCount() {
        return this._watchers.size;
    }
}
