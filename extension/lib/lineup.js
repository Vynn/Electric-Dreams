// SPDX-License-Identifier: GPL-3.0-or-later
//
// What each layer of the scene shows this time: the modules this computer can run, in
// the order to try them. Until there are preferences (milestone 8), a layer with several
// modules starts one further along its list each time the saver starts, so the
// backgrounds alternate (decision 9). Plain JavaScript with no Shell imports.

/**
 * @param {object} params
 * @param {object[]} params.layers - bottom first: {kind, ids, cycleSeconds}
 * @param {object} params.registry - the modules (registry.js)
 * @param {object} params.has - what this computer has, by need: {hardware: true}
 * @param {number} params.turn - how many times the saver has started before
 * @returns {object[]} the layers, with the ids that can run, this turn's first
 */
export function lineUp({layers, registry, has, turn}) {
    return layers.map(layer => {
        const ids = layer.ids.filter(id => registry.get(id)?.needs.every(need => has[need]));
        const first = ids.length ? turn % ids.length : 0;
        return {...layer, ids: [...ids.slice(first), ...ids.slice(0, first)]};
    });
}
