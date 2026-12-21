// SPDX-License-Identifier: GPL-3.0-or-later
//
// The modules the saver can show. Plain JavaScript with no Shell imports, so the unit
// tests run it under plain gjs. The Saver makes one in enable(), not at import.
//
// A module is a plain object:
//   id       lowercase letters, digits and '-', starting with a letter; unique
//   kind     'background' (fills the monitor) or 'face' (drawn over a background)
//   name     shown to people (in preferences, later)
//   blurb    optional, one line
//   modes    optional: the display modes it can draw in, 'per-monitor' (the default)
//            and 'span' (its part of one picture across all monitors; see scene.js)
//   needs    optional: what the computer must have for it to be shown: 'hardware'
//            (hardware-accelerated drawing). Without it the module is left out (lineup.js)
//   start(ctx, surface)  draws it on one monitor (see track.js for the surface)
//   stop(ctx, surface)   optional; whatever it made through ctx goes anyway

const ID = /^[a-z][a-z0-9-]*$/;

export const KINDS = Object.freeze(['background', 'face']);
export const MODES = Object.freeze(['per-monitor', 'span']);
export const NEEDS = Object.freeze(['hardware']);

export class Registry {
    constructor() {
        this._modules = new Map();
    }

    /**
     * Checks a module and adds it.
     *
     * @param {object} def - the module (see the top of this file)
     * @returns {object} the stored, frozen module
     */
    register(def) {
        if (!def || typeof def !== 'object')
            throw new Error('Registry: expected an object');
        for (const key of ['id', 'kind', 'name', 'start']) {
            if (def[key] === undefined || def[key] === null)
                throw new Error(`Registry: module is missing "${key}"`);
        }
        if (typeof def.id !== 'string' || !ID.test(def.id))
            throw new Error(`Registry: bad id "${def.id}"`);
        if (!KINDS.includes(def.kind))
            throw new Error(`Registry: "${def.id}" has an unknown kind "${def.kind}"`);
        if (typeof def.start !== 'function')
            throw new Error(`Registry: "${def.id}" start is not a function`);
        if (def.stop !== undefined && typeof def.stop !== 'function')
            throw new Error(`Registry: "${def.id}" stop is not a function`);
        const modes = def.modes ?? ['per-monitor'];
        if (!Array.isArray(modes) || !modes.length || modes.some(m => !MODES.includes(m)))
            throw new Error(`Registry: "${def.id}" has bad modes`);
        const needs = def.needs ?? [];
        if (!Array.isArray(needs) || needs.some(n => !NEEDS.includes(n)))
            throw new Error(`Registry: "${def.id}" has unknown needs`);
        if (this._modules.has(def.id))
            throw new Error(`Registry: duplicate id "${def.id}"`);

        const mod = Object.freeze({
            blurb: '', ...def, modes: Object.freeze([...modes]), needs: Object.freeze([...needs]),
        });
        this._modules.set(mod.id, mod);
        return mod;
    }

    get(id) {
        return this._modules.get(id);
    }

    /**
     * @param {string} [kind] - only modules of this kind
     * @returns {object[]} modules in the order they were registered
     */
    list(kind) {
        const all = [...this._modules.values()];
        return kind ? all.filter(m => m.kind === kind) : all;
    }
}
