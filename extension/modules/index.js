// SPDX-License-Identifier: GPL-3.0-or-later
//
// Every module the extension ships, and what the scene shows. Adding a saver is a
// folder in modules/ and a line here.

import aurora from './aurora/module.js';
import clock from './clock/module.js';
import rain from './rain/module.js';

export const MODULES = [aurora, rain, clock];

// One picture across all monitors (decision 8). 'per-monitor' gives each monitor its
// own; choosing between them comes with preferences in milestone 8.
export const MODE = 'span';

// Bottom first. The background is a different one each time the saver starts, in this
// order (lineup.js); rotating during a run comes in milestone 6, and choosing with
// preferences in milestone 8.
export const LAYERS = Object.freeze([
    {kind: 'background', ids: ['aurora', 'rain'], cycleSeconds: 0},
    {kind: 'face', ids: ['clock'], cycleSeconds: 0},
]);
